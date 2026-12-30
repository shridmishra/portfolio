import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { COMPONENTS_REGISTRY } from "@/src/components/ui-showcase/registry";
import { ShowcaseClient } from "../ShowcaseClient";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://shrid.site";

type Params = Promise<{ id: string }>;

export function generateStaticParams() {
  return COMPONENTS_REGISTRY.map((item) => ({ id: item.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { id } = await params;
  const component = COMPONENTS_REGISTRY.find((item) => item.id === id);

  if (!component) {
    return {
      title: "Component not found · Shrid UI",
    };
  }

  const title = `${component.name} · Shrid UI`;
  const canonicalPath = `/ui/${component.id}`;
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

export default async function ComponentShowcasePage({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;
  const component = COMPONENTS_REGISTRY.find((item) => item.id === id);

  if (!component) {
    notFound();
  }

  return <ShowcaseClient initialId={component.id} />;
}
