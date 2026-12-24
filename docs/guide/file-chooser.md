# Add files to a form

`FileChooser` from `@getaster/elements-preview` adds files to a form: people
choose them or drop them, and see each one's progress. Your application sends
and stores the bytes. Try the [request example](https://ui.getaster.now/playground/new-request.html).

For files sent with a message, use the
[conversation composer](conversation-preview.md) instead.

```ts
import { FileRefusedError, FileUploads, type FileChooser } from "@getaster/elements-preview";
import "@getaster/elements-preview/styles/files.css";

const uploads = new FileUploads<{ id: string }>({
  accept: ["image/*", ".pdf", ".log"],
  maxSize: 10 * 1024 ** 2,
  maxFiles: 5,
  async upload(file, { attempt, signal }) {
    const response = await fetch("/api/files", {
      method: "POST",
      headers: { "Idempotency-Key": attempt, "X-File-Name": encodeURIComponent(file.name) },
      body: file,
      signal,
    });
    if (response.status === 415) throw new FileRefusedError("Files of this kind can’t be added.");
    if (!response.ok) throw new Error(`Upload answered ${response.status}`);
    return response.json();
  },
  discard: ({ id }) => fetch(`/api/files/${id}`, { method: "DELETE" }),
});

const chooser = document.querySelector<FileChooser>("aster-file-chooser")!;
chooser.label = "Screenshots and logs";
chooser.uploads = uploads;
```

## Sending the form

An upload finishes before the form is sent, so the form carries what your
service returned rather than the files.

1. While `uploads.uploading.value` is true, give the send button a `reason`, such as
   "Wait for the files to finish uploading."
2. If `uploads.settled.value` is false, a file failed or was refused. Call
   `chooser.focus()` to take the person to it.
3. Send `uploads.attachments.value`. When the service has accepted the form, call
   `uploads.clear()`. It empties the list and keeps the stored files.

If sending the form fails, leave the uploads alone. The files are still
stored and listed for the next try.

## FileUploads

`new FileUploads(options, closed?)` checks files and tracks their uploads. It
doesn't touch the DOM. Aborting the `closed` signal stops every upload and
takes no more files; do that when the person leaves the form.

| Option | What it does |
| --- | --- |
| `upload(file, request)` | Stores one file and resolves to what your form refers to it by. |
| `accept` | MIME types, wildcards such as `image/*`, or extensions such as `.pdf`. Default: any. |
| `maxSize` | The largest file, in bytes. |
| `maxFiles` | How many files may be held. With 1, the chooser takes a single file. |
| `check(file, files)` | Your own rule. Return a message to refuse the file. |
| `discard(attachment)` | Deletes an upload the person removed. See [Files that are no longer used](#files-that-are-no-longer-used). |

These checks help the person. The service must check files again.

A browser may not know a file's type, and then `image/*` refuses it. List the
extensions you expect as well, such as `.heic`.

`request` has:

- `attempt`: names this file's upload. It stays the same on a retry, so the
  service can store the file once.
- `signal`: aborts when the person cancels or removes the file. Pass it on.
- `progress(fraction)`: reports from 0 to 1. `fetch` can't report how much has
  been sent; use `XMLHttpRequest` and its `upload` progress event. Without a
  report, the bar shows that work is under way.

How an upload ends decides what the person can do:

| `upload` | State | Offered |
| --- | --- | --- |
| Resolves | `ready` | Remove |
| Rejects with `FileRefusedError` | `refused`, with your message | Remove |
| Rejects with anything else | `failed`, with a general message | Retry, Remove |

Write the `FileRefusedError` message for the person. Other errors are kept in
`file.error` and never shown.

Read `files`, `uploading`, `settled` and `attachments` as signals. Call `add`,
`addStored`, `retry`, `cancel`, `remove` and `clear` to change the list.

### Files that are no longer used

`discard` runs when the person removes a file uploaded here. It is best
effort: it doesn't run when the page closes, and Aster ignores its failures.
Have your service delete uploads that no form claimed after a while.

When a form opens a record that already has files, list them with `addStored`.
They are never passed to `discard`, so leaving the form can't delete saved
files. Removing one takes it out of `attachments`; delete it when the record is
saved without it.

With `maxFiles: 1`, a second file is refused until the first is removed.

## FileChooser

| Property | What it does |
| --- | --- |
| `uploads` | The `FileUploads` to show. |
| `label` | Names the group. |
| `hint` | What to add. The size and count limits follow it. |
| `error` | The form's message about the files as a whole, such as "Add the bundle". |
| `disabled` | Takes no files and offers no actions, as while the form is being sent. |
| `note(file)` | Something to show under a file, such as a scan's result. |

Reword the text under `aster.files`. For YAML composition, register
`compositeElement(FileChooser)` and bind `uploads` to a value from your model.
