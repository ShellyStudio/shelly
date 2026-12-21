export type MapNodeKind = "page" | "widget" | "site" | "edge" | "endpoint" | "job" | "trigger" | "table" | "store" | "volume" | "remote" | "network" | "notify" | "device" | "computer" | "gpu" | "project" | "torrent";
export type MapEdgeKind = "calls" | "reads" | "writes" | "sends";

export interface MapNode {
	id: string;
	kind: MapNodeKind;
	label: string;
	detail: string | null;
	file: string | null;
	line: number | null;
	isPublic: boolean;
	isClosed: boolean;
	isMissing: boolean;
	requestsToday: number | null;
	errorsToday: number | null;
	averageMs: number | null;
	lastRun: MapRun | null;
}

export interface MapRun {
	at: number;
	durationMs: number;
	isFailed: boolean;
}

export interface MapEdge {
	from: string;
	to: string;
	kind: MapEdgeKind;
	label: string | null;
}

export type MapUnknownReason = "dynamic-sql" | "dynamic-name" | "no-handler" | "unreached";

export interface MapUnknown {
	file: string;
	line: number;
	text: string;
	reason: MapUnknownReason;
}

export interface ProjectMap {
	nodes: MapNode[];
	edges: MapEdge[];
	unknown: MapUnknown[];
}

export interface MapEdgeChange {
	key: string;
	added: string[];
	removed: string[];
}

export interface MapChanges {
	since: string | null;
	addedNodes: string[];
	removedNodes: MapNode[];
	addedEdges: string[];
	removedEdges: MapEdge[];
	changedEdges: MapEdgeChange[];
}

export type ProjectMapView = ProjectMap & { changes: MapChanges | null }

export type ModuleKind = "entry" | "page" | "route" | "job" | "service" | "db" | "module" | "package";
export type ModuleLinkKind = "imports" | "calls" | "cycle";

export interface ModuleRow {
	name: string;
	side: string | null;
	line: number | null;
	key: string | null;
	isUnused: boolean;
}

export interface ProjectModule {
	id: string;
	path: string;
	kind: ModuleKind;
	lines: number | null;
	rows: ModuleRow[];
	isOrphan: boolean;
	users: number | null;
}

export interface ModuleLink {
	from: string;
	to: string;
	kind: ModuleLinkKind;
	names: string[];
}

export interface ProjectModules {
	modules: ProjectModule[];
	links: ModuleLink[];
}

export type FlowActorKind = "page" | "site" | "client" | "schedule" | "handler" | "database" | "store" | "volume" | "remote" | "network" | "notify" | "project" | "torrent";
export type FlowStepKind = "calls" | "reads" | "writes" | "sends" | "back" | "error";
export type FlowBlockKind = "opt" | "loop" | "transaction";

export interface FlowActor {
	id: string;
	kind: FlowActorKind;
	label: string;
}

export type FlowStep =
	| { type: "message"; from: string; to: string; kind: FlowStepKind; text: string; file: string | null; line: number | null }
	| { type: "self"; at: string; text: string; place: string | null; file: string | null; line: number | null }
	| { type: "block"; kind: FlowBlockKind; condition: string; steps: FlowStep[] }

export interface Flow {
	id: string;
	title: string;
	file: string;
	line: number;
	actors: FlowActor[];
	steps: FlowStep[];
}

export interface ProjectFlows {
	flows: Flow[];
}