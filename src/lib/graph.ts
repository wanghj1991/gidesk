import type { CommitEntry } from "./ipc";

export interface GraphEdge {
  fromRow: number;
  fromLane: number;
  toRow: number;
  toLane: number;
  color: number;
}

export interface GraphLayout {
  rows: number[];
  laneCount: number;
  edges: GraphEdge[];
}

/**
 * 简化的提交图画布布局：按拓扑序为每个提交分配泳道，
 * 首个父提交继承当前泳道，其余父提交另开泳道。
 */
export function layoutGraph(commits: CommitEntry[]): GraphLayout {
  const rowOf = new Map<string, number>();
  commits.forEach((commit, row) => rowOf.set(commit.hash, row));

  const lanes: (string | null)[] = [];
  const rows: number[] = [];
  const edges: GraphEdge[] = [];

  const alloc = (): number => {
    const free = lanes.indexOf(null);
    if (free >= 0) return free;
    lanes.push(null);
    return lanes.length - 1;
  };

  commits.forEach((commit, row) => {
    let lane = lanes.indexOf(commit.hash);
    if (lane === -1) {
      lane = alloc();
      lanes[lane] = commit.hash;
    }
    lanes[lane] = null;
    rows[row] = lane;

    commit.parents.forEach((parent, index) => {
      // 父提交不在当前集合（如筛选后的结果）时不占泳道，否则泳道会持续泄漏
      const toRow = rowOf.get(parent);
      if (toRow === undefined) return;
      let parentLane = lanes.indexOf(parent);
      if (parentLane === -1) {
        if (index === 0) {
          parentLane = lane;
        } else {
          parentLane = alloc();
        }
        lanes[parentLane] = parent;
      }
      edges.push({
        fromRow: row,
        fromLane: lane,
        toRow,
        toLane: parentLane,
        color: parentLane,
      });
    });
  });

  const laneCount = rows.reduce((max, lane) => Math.max(max, lane + 1), 1);
  return { rows, laneCount, edges };
}

export const LANE_COLORS = ["#4a9eff", "#5fbf77", "#d9a441", "#a56de2", "#e5484d", "#2bb3b1"];
