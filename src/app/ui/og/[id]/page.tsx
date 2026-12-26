import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { COMPONENTS_REGISTRY } from "@/src/components/ui-showcase/registry";
import { OgCardClient } from "./OgCardClient";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export function generateStaticParams() {
  return COMPONENTS_REGISTRY.map((item) => ({ id: item.id }));
}

export default async function OgCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const component = COMPONENTS_REGISTRY.find((item) => item.id === id);

  if (!component) {
    notFound();
  }

  return <OgCardClient id={component.id} name={component.name} />;
}
