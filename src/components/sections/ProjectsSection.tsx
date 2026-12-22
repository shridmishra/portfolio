"use client";

import React, { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button } from "@/src/components/ui/button";
import { ProjectCard } from "@/src/components/ui/project-card";
import { projects } from "@/src/lib/constants";
import Title from "@/src/components/ui/title";
import { SeparatorLine } from "@/src/components/ui/separator-line";
import { ChevronRight } from "lucide-react";

const ProjectModal = dynamic(
  () => import("@/src/components/ui/project-modal").then((m) => m.ProjectModal),
  { ssr: false }
);

export const ProjectsSection = () => {
  const [selectedProject, setSelectedProject] = useState<typeof projects[0] | null>(null);
  const [preloadVideo, setPreloadVideo] = useState<string | null>(null);

  const displayedProjects = projects.slice(0, 8);

  return (
    <section>
      <div className="max-w-6xl mx-auto">
        {/* Section Header */}
        <Title title="Proof Of Work" />

        <SeparatorLine />

        {/* Projects Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6 lg:gap-6 my-4">
          {displayedProjects.map((project, index) => (
            <div
              key={`${project.title}-${project.category}-${index}`}
              className="group h-full"
              style={{
                animationDelay: `${index * 120}ms`,
                animationFillMode: "both",
              }}
              onMouseEnter={() => {
                if (project.video) {
                  setPreloadVideo(project.video);
                }
              }}
            >
              <ProjectCard
                title={project.title}
                description={project.description}
                tech={project.tech}
                link={project.link}
                source={project.code}
                imageSrc={project.imageSrc}
                video={project.video}
                isLandingPage={project.category === "landing"}
                onClick={() => setSelectedProject(project)}
              />
            </div>
          ))}
        </div>

        {/* Hidden Video Preloader */}
        {preloadVideo && (
          <video
            src={preloadVideo}
            preload="metadata"
            className="hidden"
            muted
            playsInline
          />
        )}

        <ProjectModal 
          isOpen={!!selectedProject}
          onClose={() => setSelectedProject(null)}
          project={selectedProject}
        />

        {/* Footer CTA */}
        <footer>
          <div className="flex justify-center py-2">
            <Button asChild variant="outline" className="group">
              <Link href="/projects">
                Explore More Projects
                <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform duration-300" />
              </Link>
            </Button>
          </div>
        </footer>
      </div>

    </section>
  );
};
