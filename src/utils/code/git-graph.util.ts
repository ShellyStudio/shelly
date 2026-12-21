import { GitCommit } from "@/interfaces/git.interface";

export type GitGraphLine = [number, number];

export interface GitGraphRow {
	commit: GitCommit;
	lane: number;
	top: GitGraphLine[];
	bottom: GitGraphLine[];
}

export const gitGraph = (commits: GitCommit[]): { rows: GitGraphRow[]; width: number } => {
	const known = new Set(commits.map(commit => commit.hash));
	let lanes: (string | null)[] = [];
	let width = 1;
	const rows = commits.map(commit => {
		let lane = lanes.indexOf(commit.hash);
		const isContinued = lane !== -1;
		if (!isContinued) {
			lane = lanes.indexOf(null);
			if (lane === -1) lane = lanes.length;
		}
		const before = [...lanes];
		before[lane] = isContinued ? before[lane] : null;
		const top: GitGraphLine[] = [];
		before.forEach((hash, index) => {
			if (hash === null) return;
			top.push([index, hash === commit.hash ? lane : index]);
		});
		const after = before.map(hash => (hash === commit.hash ? null : hash));
		const parents = commit.parents.filter(parent => known.has(parent));
		const bottom: GitGraphLine[] = [];
		parents.forEach((parent, order) => {
			let target = after.indexOf(parent);
			if (target === -1) {
				target = order === 0 && after[lane] === null ? lane : after.indexOf(null);
				if (target === -1) target = after.length;
				after[target] = parent;
			}
			bottom.push([lane, target]);
		});
		after.forEach((hash, index) => {
			if (hash !== null && !bottom.some(([, target]) => target === index) && before[index] === hash) bottom.push([index, index]);
		});
		while (after.length > 0 && after[after.length - 1] === null) after.pop();
		lanes = after;
		width = Math.max(width, before.length, after.length, lane + 1);
		return { commit, lane, top, bottom }
	});
	return { rows, width }
}