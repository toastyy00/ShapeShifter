"use client";

import { useOverview } from "../lib/dashboard-store";
import { requestPositionFocus } from "../lib/position-focus";
import { ActivityFeed } from "./activity";
import { ActivityFilterButton } from "./activity-filter-button";

export function DesktopActivityRail() {
  const { overview } = useOverview();
  const positionIds = new Set((overview?.positions ?? []).map((s) => s.position.id));

  return (
    <aside
      aria-label="Activity"
      className="hidden wide:sticky wide:top-0 wide:flex wide:h-[100dvh] wide:flex-col wide:overflow-hidden wide:border-l wide:border-line wide:bg-bg"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-1">
          <ActivityFilterButton />
          <span className="text-[10px] uppercase tracking-[0.14em] text-dim">Activity</span>
        </div>
        <span className="text-[10px] uppercase tracking-[0.14em] text-dim">Latest</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {overview ? (
          <ActivityFeed
            events={overview.activity}
            limit={20}
            cluster={overview.config.cluster}
            positionIds={positionIds}
            onJump={requestPositionFocus}
          />
        ) : (
          <div className="px-4 py-6 text-[11px] text-dim">loading</div>
        )}
      </div>
    </aside>
  );
}
