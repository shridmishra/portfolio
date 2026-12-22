"use client";
import React, { useState, useEffect, useMemo } from "react";
import { Skeleton } from "@/src/components/ui/skeleton";

interface ContributionDay {
  date: string;
  contributionCount: number;
  color: string;
}

interface ContributionWeek {
  contributionDays: ContributionDay[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const getContributionIntensity = (count: number) => {
  if (count === 0) return "bg-secondary border-none";
  if (count <= 2) return "bg-green-400 dark:bg-green-900 border-none";
  if (count <= 5) return "bg-green-500 dark:bg-green-700 border-none";
  if (count <= 8) return "bg-green-600 dark:bg-green-500 border-none";
  return "bg-green-800 dark:bg-green-300 border-none";
};

const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });

const buildMockData = (): { weeks: ContributionWeek[]; total: number } => {
  const weeks: ContributionWeek[] = [];
  const today = new Date();
  const oneYearAgo = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
  const currentDate = new Date(oneYearAgo);
  currentDate.setDate(currentDate.getDate() - currentDate.getDay());
  let total = 0;

  for (let week = 0; week < 53; week++) {
    const contributionDays: ContributionDay[] = [];
    for (let day = 0; day < 7; day++) {
      if (currentDate <= today) {
        const rand = Math.random();
        let contributionCount = 0;
        if (rand > 0.7) contributionCount = Math.floor(Math.random() * 3) + 1;
        else if (rand > 0.85) contributionCount = Math.floor(Math.random() * 5) + 4;
        else if (rand > 0.95) contributionCount = Math.floor(Math.random() * 10) + 8;
        total += contributionCount;
        contributionDays.push({
          date: currentDate.toISOString().split("T")[0],
          contributionCount,
          color: contributionCount === 0 ? "#161b22" : "#39d353",
        });
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    if (contributionDays.length > 0) {
      weeks.push({ contributionDays });
    }
  }
  return { weeks: weeks.slice(-43), total };
};

export default function GitHubContributionGraph() {
  const [contributionData, setContributionData] = useState<ContributionWeek[]>([]);
  const [totalContributions, setTotalContributions] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch("/api/github-contributions");
        if (!res.ok) throw new Error("Failed");
        const data = await res.json();
        if (cancelled) return;
        if (data?.error || !Array.isArray(data?.weeks)) {
          throw new Error("Invalid data");
        }
        setContributionData(data.weeks.slice(-43));
        setTotalContributions(data.totalContributions ?? 0);
      } catch {
        if (cancelled) return;
        const mock = buildMockData();
        setContributionData(mock.weeks);
        setTotalContributions(mock.total);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const monthLabels = useMemo(() => {
    if (!contributionData.length) return null;

    let prevMonth = -1;
    return (
      <div className="flex gap-1 mb-1">
        {contributionData.map((week, i) => {
          const firstDay = week.contributionDays[0];
          if (!firstDay) return <div key={i} className="w-2.5" />;
          const monthIndex = new Date(firstDay.date).getMonth();
          const showLabel = i === 0 || monthIndex !== prevMonth;
          prevMonth = monthIndex;

          if (showLabel) {
            return (
              <div
                key={i}
                className="text-xs text-secondary w-2.5 text-center font-mono"
                style={{ marginLeft: i === 0 ? 2 : 0 }}
              >
                {MONTHS[monthIndex]}
              </div>
            );
          }
          return <div key={i} className="w-2.5" />;
        })}
      </div>
    );
  }, [contributionData]);

  return (
    <div className="p-4 md:p-6 group w-full h-full flex items-center justify-center">
      <div className="w-fit">
        {loading ? (
          <div className="space-y-2">
            <div className="flex gap-1 mb-1">
              {[...Array(12)].map((_, i) => (
                <Skeleton key={i} className="h-3 w-8" />
              ))}
            </div>
            <div className="flex gap-1">
              {[...Array(43)].map((_, weekIndex) => (
                <div key={weekIndex} className="flex flex-col gap-1">
                  {[...Array(7)].map((_, dayIndex) => (
                    <Skeleton key={dayIndex} className="w-2.5 h-2.5 rounded-xs" />
                  ))}
                </div>
              ))}
            </div>
            <div className="flex justify-between items-center mt-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ) : (
          <>
            {monthLabels}

            <div className="flex gap-1">
              {contributionData.map((week, weekIndex) => (
                <div key={weekIndex} className="flex flex-col gap-1">
                  {week.contributionDays.map((day, dayIndex) => (
                    <div
                      key={dayIndex}
                      title={
                        day.contributionCount === 0
                          ? `No contributions on ${formatDate(day.date)}`
                          : `${day.contributionCount} contribution${day.contributionCount !== 1 ? "s" : ""} on ${formatDate(day.date)}`
                      }
                      className={`w-2.5 h-2.5 border rounded-xs cursor-pointer transition-colors duration-150 hover:border-gray-400 ${getContributionIntensity(
                        day.contributionCount
                      )}`}
                    />
                  ))}
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center mt-4">
              <div className="text-xs text-secondary">
                <span className="font-medium text-secondary">{totalContributions.toLocaleString()}</span> commits
              </div>
              <div className="flex items-center gap-2 text-xs text-secondary">
                <span>Less</span>
                <div className="flex gap-1">
                  <div className="w-2.5 h-2.5 bg-secondary rounded-sm" />
                  <div className="w-2.5 h-2.5 bg-green-200 dark:bg-green-900 rounded-sm" />
                  <div className="w-2.5 h-2.5 bg-green-400 dark:bg-green-700 rounded-sm" />
                  <div className="w-2.5 h-2.5 bg-green-600 dark:bg-green-500 rounded-sm" />
                  <div className="w-2.5 h-2.5 bg-green-800 dark:bg-green-300 rounded-sm" />
                </div>
                <span>More</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
