import sinabis from "./mail-sinabis.js";

const description = text => ({ "@Org.OData.Core.V1.Description": text });
export const metadata = {
  $Version: "4.01",
  $EntityContainer: "Mail.Container",
  $Reference: {
    "https://oasis-tcs.github.io/odata-vocabularies/vocabularies/Org.OData.Core.V1.json": {
      $Include: [{ $Namespace: "Org.OData.Core.V1", $Alias: "Core" }],
    },
  },
  Mail: {
    Message: {
      $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" },
      senderAddress: {}, sender: description("From"), recipient: description("To"),
      subject: description("Subject"), body: description("Message"), folder: description("Folder"),
      unread: { $Type: "Edm.Boolean", ...description("Unread") },
      date: { $Type: "Edm.DateTimeOffset", ...description("Received") },
      thread: {}, snippet: {}, locale: {}, attachments: {}, rich: {}, cc: {},
      starred: { $Type: "Edm.Boolean" },
    },
    Container: { $Kind: "EntityContainer", Messages: { $Collection: true, $Type: "Mail.Message" } },
  },
};

const address = "alex@example.test";
const openingThread = [
  {
    sender: { name: "Priya Shah", address: "priya.shah@example.test" },
    date: "2024-06-10T09:12:00Z",
    subject: "Saturday access at North Dock",
    body: "Hi Alex,\n\nWe have the east gate booked from 08:00 to 10:00 on Saturday. Can you send the arrival window to the survey crew once Maya confirms the equipment drop?\n\nPriya",
    snippet: "We have the east gate booked from 08:00 to 10:00 on Saturday.",
    folder: "Inbox",
  },
  {
    sender: { name: "Alex Morgan", address },
    to: [{ address: "priya.shah@example.test" }, { address: "maya.wilson@example.test" }],
    date: "2024-06-10T10:46:00Z",
    subject: "Re: Saturday access at North Dock",
    body: "The crew can be there for 08:15. I’ll hold the instructions until Maya confirms. Could we have someone at the gate to meet the van?\n\nAlex",
    snippet: "The crew can be there for 08:15. I’ll hold the instructions until Maya confirms.",
    folder: "Sent",
  },
  {
    sender: { name: "Maya Wilson", address: "maya.wilson@example.test" },
    cc: [{ address: "priya.shah@example.test" }],
    date: "2024-06-11T08:28:00Z",
    subject: "Re: Saturday access at North Dock",
    body: "The east gate failed its safety check this morning. Please move the crew to the west gate for 09:30. I’ll meet the van there. The pedestrian entrance beside the warehouse will still be open.\n\nMaya",
    snippet: "Please move the crew to the west gate for 09:30. I’ll meet the van there.",
    folder: "Inbox",
    unread: true,
    attachments: [
      { name: "north-dock-access.pdf", ref: "attachment:north-dock-access.pdf" },
      { name: "survey-crew-briefing.docx", ref: "attachment:survey-crew-briefing.docx" },
      { name: "saturday-arrivals.xlsx", ref: "attachment:saturday-arrivals.xlsx" },
      { name: "north-dock-briefing.pptx", ref: "attachment:north-dock-briefing.pptx" },
      { name: "north-dock-map.png", ref: "attachment:north-dock-map.png" },
      { name: "arrival-checklist.csv", ref: "attachment:arrival-checklist.csv" },
      { name: "crew-notes.txt", ref: "attachment:crew-notes.txt" },
    ],
  },
].map(message => ({ to: [{ address }], ...message, thread: "north-dock-access", locale: "en" }));

const regionalThreads = [
  {
    thread: "workshop-ar", locale: "ar", date: "2024-06-07T10:00:00Z",
    sender: { name: "ليلى منصور", address: "layla.mansour@example.test" },
    to: [{ address }], folder: "Inbox",
    subject: "تأكيد موعد ورشة North Dock",
    body: "مرحبًا أليكس،\n\nأصبح موعد الورشة يوم الثلاثاء في العاشرة صباحًا. هل يمكنك تأكيد عدد المشاركين حتى نحجز القاعة المناسبة؟\n\nليلى",
    snippet: "أصبح موعد الورشة يوم الثلاثاء في العاشرة صباحًا.",
  },
  {
    thread: "workshop-ar", locale: "ar", date: "2024-06-07T11:00:00Z",
    sender: { name: "Alex Morgan", address },
    to: [{ address: "layla.mansour@example.test" }], folder: "Sent",
    subject: "رد: تأكيد موعد ورشة North Dock",
    body: "شكرًا يا ليلى. أكّد ثمانية أشخاص حضورهم. سأرسل أسماءهم إلى الاستقبال صباح الاثنين.\n\nأليكس",
    snippet: "أكّد ثمانية أشخاص حضورهم.",
  },
  {
    thread: "equipment-he", locale: "he", date: "2024-06-09T09:00:00Z",
    sender: { name: "נועה לוי", address: "noa.levi@example.test" },
    to: [{ address }], folder: "Inbox",
    subject: "איסוף ציוד לסקר North Dock",
    body: "שלום אלכס,\n\nהציוד מוכן לאיסוף במחסן. אפשר להגיע ביום שני בין תשע לאחת עשרה. צריך שאשמור גם סוללה נוספת?\n\nנועה",
    snippet: "הציוד מוכן לאיסוף במחסן ביום שני.",
  },
  {
    thread: "equipment-he", locale: "he", date: "2024-06-09T11:00:00Z",
    sender: { name: "Alex Morgan", address },
    to: [{ address: "noa.levi@example.test" }], folder: "Sent",
    subject: "תשובה: איסוף ציוד לסקר North Dock",
    body: "תודה, נועה. אגיע בעשר. אשמח לסוללה נוספת, כי נהיה בשטח עד אחר הצהריים.\n\nאלכס",
    snippet: "אגיע בעשר. אשמח לסוללה נוספת.",
  },
];

const fixtures = [...sinabis, ...regionalThreads, ...openingThread];
export const data = {
  Messages: fixtures.map((message, index) => ({
    id: index + 1,
    sender: message.sender.name,
    senderAddress: message.sender.address,
    recipient: message.to.map(person => person.address).join(", "),
    cc: (message.cc ?? []).map(person => person.address).join(", "),
    subject: message.subject,
    body: message.body,
    folder: message.folder,
    unread: message.unread ?? (message.folder === "Inbox" && index % 3 === 0),
    date: new Date(message.date).toISOString(),
    thread: message.thread,
    snippet: message.snippet,
    locale: message.locale,
    attachments: JSON.stringify(message.attachments ?? []),
    rich: "",
    starred: index % 11 === 0,
  })),
};
