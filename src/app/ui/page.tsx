import type { Metadata } from "next";
import { ShowcaseClient, DEFAULT_COMPONENT } from "./ShowcaseClient";
import { VISIBLE_COMPONENTS } from "@/src/components/ui-showcase/registry";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://shrid.site";

export const metadata: Metadata = (() => {
  const component =
    VISIBLE_COMPONENTS.find((item) => item.id === DEFAULT_COMPONENT) ??
    VISIBLE_COMPONENTS[0];
  const title = `${component.name} · Shrid UI`;
  const ogImageUrl = `${siteUrl}/og/ui/${component.id}.png`;

  return {
    title: {
      absolute: title,
    },
    description: component.description,
    alternates: {
      canonical: "/ui",
    },
    openGraph: {
      type: "website",
      url: `${siteUrl}/ui`,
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
})();

export default function ShowcasePage() {
  return <ShowcaseClient initialId={DEFAULT_COMPONENT} />;
}
