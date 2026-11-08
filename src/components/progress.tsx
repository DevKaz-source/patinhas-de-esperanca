"use client";
import { motion, useReducedMotion } from "motion/react";
import { progressPercent } from "@/lib/utils";
export function Progress({ total, goal }: { total: number; goal: number }) {
  const reduce = useReducedMotion();
  const value = progressPercent(total, goal);
  return (
    <div
      role="progressbar"
      aria-label="Meta arrecadada"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
      className="h-2.5 overflow-hidden rounded-full bg-[#e4e8dd]"
    >
      <motion.div
        initial={{ width: reduce ? `${value}%` : 0 }}
        animate={{ width: `${value}%` }}
        transition={{ duration: reduce ? 0 : 1, ease: "easeOut" }}
        className="h-full rounded-full bg-[#6b8c59]"
      />
    </div>
  );
}
