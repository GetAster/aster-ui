import { Issues } from "./issues.tsx";

export default function Page() {
  return (
    <main>
      <h1>Issues</h1>
      <Issues serviceRoot={process.env.ASTER_ODATA_URL ?? "/odata"} />
    </main>
  );
}
