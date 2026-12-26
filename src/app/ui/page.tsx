import type { Metadata } from "next";
import { VISIBLE_COMPONENTS } from "@/src/components/ui-showcase/registry";
import { ShowcaseClient, DEFAULT_COMPONENT } from "./ShowcaseClient";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://shrid.site";

type SearchParams = Promise<{ c?: string | string[] }>;

function resolveComponent(raw?: string | string[]) {
  const id = typeof raw === "string" ? raw : undefined;
  return (
    VISIBLE_COMPONENTS.find((item) => item.id === id) ??
    VISIBLE_COMPONENTS.find((item) => item.id === DEFAULT_COMPONENT) ??
    VISIBLE_COMPONENTS[0]
  );
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const params = await searchParams;
  const hasExplicitId = typeof params.c === "string" && VISIBLE_COMPONENTS.some((item) => item.id === params.c);
  const component = resolveComponent(params.c);
  const title = `${component.name} · Shrid UI`;
  const canonicalPath = hasExplicitId ? `/ui?c=${component.id}` : "/ui";
  const ogImageUrl = `${siteUrl}/og/ui/${component.id}.png`;

  return {
    title: {
      absolute: title,
    },
    description: component.description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      url: `${siteUrl}${canonicalPath}`,
      title,
      description: component.description,
      siteName: "Shrid Mishra",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${component.name} component preview`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: "@ShridMishra",
      creator: "@ShridMishra",
      title,
      description: component.description,
      images: [ogImageUrl],
    },
  };
}

export default async function ShowcasePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const component = resolveComponent(params.c);

  return <ShowcaseClient initialId={component.id} />;
}
