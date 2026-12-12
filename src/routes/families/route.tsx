import { createFileRoute } from "@tanstack/react-router";
import { assetFetch } from "@/lib/fonts/asset-fetch";
import { absoluteUrl, pageTitle } from "@/lib/site";

const title = pageTitle("Font Family Index");
const description =
  "Browse all open-source font families in FontFridge in alphabetical order.";
export const Route = createFileRoute("/families")({
  loader: async () => {
    const response = await assetFetch("/designer-index.json");
    if (!response.ok) throw new Error("Unable to load font families");
    const families: { id: string; name: string }[] = await response.json();
    return families
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
  },
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: absoluteUrl("/families") },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/families") }],
  }),
  component: Directory,
});

function Directory() {
  const families = Route.useLoaderData();
  return (
    <main className="mx-auto h-dvh max-w-5xl overflow-y-auto p-6">
      <a href="/" className="text-sm underline">
        FontFridge
      </a>
      <h1 className="my-6 font-heading text-3xl">Font family index</h1>
      <ul className="columns-1 gap-8 sm:columns-2 lg:columns-3">
        {families.map(({ id, name }) => (
          <li className="break-inside-avoid py-1" key={id}>
            <a
              className="hover:underline"
              href={`/instances/${encodeURIComponent(id)}`}
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
