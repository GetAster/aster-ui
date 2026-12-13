import { DataContext } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import wasm from "@getaster/mock/wasm/odata_mock.wasm?url";

const metadata = {
  $Version: "4.01",
  $EntityContainer: "Example.Container",
  Example: {
    Issue: {
      $Kind: "EntityType", $Key: ["id"],
      id: { $Type: "Edm.Int32" },
      title: { $Nullable: false, $MaxLength: 80 },
      points: { $Type: "Edm.Int32" },
    },
    Container: {
      $Kind: "EntityContainer",
      Issues: { $Type: "Example.Issue", $Collection: true, "@Org.OData.Core.V1.OptimisticConcurrency": [] },
    },
  },
};

export async function connectDemo(extraIssues = 0) {
  const mock = await createMockService({
    metadata,
    data: { Issues: [
      { id: 1, title: "Clear the archived requests", points: 3 },
      { id: 2, title: "Review workspace permissions", points: 5 },
      { id: 3, title: "Update the support guide", points: 2 },
      ...Array.from({ length: extraIssues }, (_, index) => ({
        id: index + 4, title: `Issue ${index + 4}`, points: 1,
      })),
    ] },
    wasm: new URL(wasm, location.href),
  });
  let saves = 0;
  const context = await DataContext.connect(request => {
    if (request.method === "PATCH") saves++;
    return mock.transport(request);
  });
  const changeTitle = (id: number, title: string) => mock.external({
    method: "PATCH", url: `Issues(${id})`,
    headers: { "content-type": "application/json" }, body: JSON.stringify({ title }),
  });
  return { context, saves: () => saves, changeTitle };
}
