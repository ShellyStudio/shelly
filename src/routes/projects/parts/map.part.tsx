import clsx from "clsx";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CategoryIcon, GlobeIcon, NotificationIcon, PaperIcon, SendIcon, ShowIcon, SwapIcon, TimeCircleIcon } from "@/assets/icons/iconly/bold";
import { BoxIcon, ChipIcon, CloudIcon, DiskIcon, DownloadIcon, GpuIcon, MonitorIcon } from "@/assets/icons/custom";
import projectsStyles from "../projects.module.scss";
import { projectsApi } from "@/api/projects.api";
import { MapEdge, MapEdgeKind, MapNode, MapNodeKind, ProjectFlows, ProjectMapView, ProjectModules } from "@/interfaces/project-map.interface";
import { MapChangesList } from "@/routes/projects/parts/map-changes.part";
import { FlowView } from "@/routes/projects/parts/map-flow.part";
import { callsLabelOf, linkLabelOf, MODULE_COLUMNS, ModuleCard, moduleColumnOf, touchedBy } from "@/routes/projects/parts/map-modules.part";
import { Project } from "@/interfaces/projects.interface";
import { CardWidget, NoticeWidget, RevealWidget, SelectOptionWidget, SkeletonWidget, StyledTextWidget, TooltipWidget } from "@/widget";
import { PORT_GAP, portsNeeded, routeEdges } from "@/utils/map/map-route.util";
import { DATABASE_ID, GridCell, Schema, schemaOf } from "@/utils/map/map-schema.util";
import { ArrowSide, routeGrid } from "@/utils/map/map-grid-route.util";
import { median, neighboursOf, orderColumns } from "@/utils/map/map-order.util";
import { formatRelative } from "@/utils/format.util";
import { ChangeMark, changeCount, hasMapChanges, marksOf, withRemoved } from "@/utils/map/map-changes.util";

type IconComponent = React.FC<{ size?: number; className?: string }>;

interface Line {
	key: string;
	d: string;
	kind: string;
	label?: string | null;
	labelX?: number;
	labelY?: number;
	endX?: number;
	endY?: number;
	isLoop?: boolean;
	isBack?: boolean;
	arrow?: ArrowSide;
	isLabelEnd?: boolean;
}

type MapView = "schema" | "modules" | "flows";

const ICONS: Record<MapNodeKind, IconComponent> = {
	page: PaperIcon,
	widget: CategoryIcon,
	site: GlobeIcon,
	edge: CloudIcon,
	endpoint: SwapIcon,
	job: TimeCircleIcon,
	trigger: ShowIcon,
	table: CategoryIcon,
	store: BoxIcon,
	volume: DiskIcon,
	remote: CloudIcon,
	network: SendIcon,
	notify: NotificationIcon,
	device: MonitorIcon,
	computer: ChipIcon,
	gpu: GpuIcon,
	project: BoxIcon,
	torrent: DownloadIcon
}

const BACK_MARGIN = 18;
const BACK_LANE_GAP = 10;
const BACK_RADIUS = 8;
const BACK_EXIT = 12;
const HOVER_LEAVE_MS = 180;
const EDGE_KINDS: MapEdgeKind[] = ["calls", "reads", "writes", "sends"];
const MIN_SCALE = 0.4;
const MAX_SCALE = 2;
const ZOOM_STEP = 1.2;
const FIT_PADDING = 48;
const FIT_MIN_SCALE = 0.5;
const GRID_SIZE = 24;
const DRAG_THRESHOLD = 4;
const ALIGN_MAX_LINKS = 3;
const SCHEMA_ALIGNED = [0, 2];
const MODULES_ALIGNED = [0, 2, 3];

interface View {
	x: number;
	y: number;
	scale: number;
}

interface Drag {
	startX: number;
	startY: number;
	pointer: number;
	isMoving: boolean;
	from: View;
}

const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const offsetIn = (element: HTMLElement, scene: HTMLElement): { x: number; y: number } => {
	let x = 0;
	let y = 0;
	let current: HTMLElement | null = element;
	while (current && current !== scene) {
		x += current.offsetLeft;
		y += current.offsetTop;
		current = current.offsetParent as HTMLElement | null;
	}
	return { x, y }
}
const formatDuration = (milliseconds: number, language: string): string => (
	milliseconds < 1000
		? new Intl.NumberFormat(language, { style: "unit", unit: "millisecond", unitDisplay: "short" }).format(Math.round(milliseconds))
		: new Intl.NumberFormat(language, { style: "unit", unit: "second", unitDisplay: "short", maximumFractionDigits: 1 }).format(milliseconds / 1000)
);

const EDGE_DETAIL = /^(\d+) files(?: · (\w+))?$/;

export const isSearchPage = (node: MapNode): boolean => node.kind === "endpoint" && node.label.startsWith("PAGE ");

const detailOf = (node: MapNode, t: (key: string, options?: Record<string, unknown>) => string): string | null => {
	if (isSearchPage(node)) return t(node.detail === "indexed" ? "projects.map.page-indexed" : "projects.map.page-hidden");
	if (node.kind === "computer" && node.detail) return node.detail.split(", ").map(part => t(`projects.permissions.computer.${part}`)).join(", ");
	const edge = node.kind === "edge" && node.detail ? EDGE_DETAIL.exec(node.detail) : null;
	if (edge) return t(edge[2] ? "projects.map.edge-detail" : "projects.map.edge-files", { count: Number(edge[1]), version: edge[2] });
	return node.detail;
}

const CODE_KINDS = new Set<MapNodeKind>(["endpoint", "table", "store", "volume", "remote", "network", "job", "trigger", "device", "computer", "gpu", "project", "torrent"]);

const chainOf = (edges: MapEdge[], start: string): { nodes: Set<string>; edges: Set<MapEdge> } => {
	const nodes = new Set([start]);
	const lit = new Set<MapEdge>();
	const follow = (forward: boolean) => {
		const queue = [start];
		const seen = new Set([start]);
		while (queue.length > 0) {
			const current = queue.shift() as string;
			for (const edge of edges) {
				const [from, to] = forward ? [edge.from, edge.to] : [edge.to, edge.from];
				if (from !== current) continue;
				lit.add(edge);
				nodes.add(to);
				if (!seen.has(to)) {
					seen.add(to);
					queue.push(to);
				}
			}
		}
	}
	follow(true);
	follow(false);
	return { nodes, edges: lit }
}

const Node: React.FC<{
	node: MapNode;
	isDim: boolean;
	isActive: boolean;
	nodeRef: (element: HTMLButtonElement | null) => void;
	onHover: (id: string | null) => void;
	onOpen: (node: MapNode) => void;
	minHeight?: number;
	mark?: ChangeMark;
}> = ({ node, isDim, isActive, nodeRef, onHover, onOpen, minHeight, mark }) => {
	const { t, i18n } = useTranslation();
	const Icon = ICONS[node.kind];
	const calls = node.requestsToday ?? 0;
	const label = node.kind === "site" || node.kind === "edge" || node.kind === "notify" || node.kind === "computer" || node.kind === "gpu" || node.kind === "torrent" ? t(`projects.map.kinds.${node.kind}`) : node.label;
	const facts = [
		node.kind === "site" || node.kind === "notify" || node.kind === "computer" || node.kind === "gpu" || node.kind === "torrent" || node.kind === "edge" ? null : t(isSearchPage(node) ? "projects.map.search-page" : `projects.map.kinds.${node.kind}`),
		detailOf(node, t),
		node.isPublic && !isSearchPage(node) ? t("projects.map.public") : null,
		calls > 0 ? t("projects.api.requests", { count: calls, formatted: new Intl.NumberFormat(i18n.language).format(calls) }) : null,
		calls > 0 && node.averageMs !== null ? t("projects.map.average", { time: formatDuration(node.averageMs, i18n.language) }) : null,
		node.lastRun ? t("projects.map.ran", { time: formatRelative(node.lastRun.at, i18n.language), duration: formatDuration(node.lastRun.durationMs, i18n.language) }) : null
	].filter(Boolean).join(" · ");
	const errors = node.errorsToday ?? 0;
	const isFailing = errors > 0 || !!node.lastRun?.isFailed;
	const warning = node.isMissing ? t("projects.map.missing") : node.isClosed ? t("projects.map.closed") : null;
	const failure = errors > 0 ? t("projects.map.errors", { count: errors }) : node.lastRun?.isFailed ? t("projects.map.run-failed") : null;

	return (
		<button
			ref={nodeRef}
			type="button"
			disabled={!node.file}
			data-map-node={node.id}
			data-map-file={node.file ?? undefined}
			data-map-line={node.line ?? 1}
			className={clsx(
				projectsStyles.map__node,
				projectsStyles[`map__node--${node.kind}`],
				{
					[projectsStyles["map__node--dim"]]: isDim,
					[projectsStyles["map__node--active"]]: isActive,
					[projectsStyles["map__node--warning"]]: !!warning,
					[projectsStyles["map__node--search"]]: isSearchPage(node),
					[projectsStyles["map__node--live"]]: calls > 0 || !!node.lastRun,
					[projectsStyles["map__node--failing"]]: isFailing,
					[projectsStyles[`map__node--${mark}`]]: !!mark
				}
			)}
			style={minHeight ? { minHeight } : undefined}
			onMouseEnter={() => onHover(node.id)}
			onMouseLeave={() => onHover(null)}
			onFocus={() => onHover(node.id)}
			onBlur={() => onHover(null)}
			onClick={() => onOpen(node)}
		>
			<span
				aria-hidden
				className={projectsStyles.map__icon}
			>
				<Icon size={16} />
			</span>
			<span className={projectsStyles.map__text}>
				<span className={clsx(
					projectsStyles.map__label,
					{
						[projectsStyles["map__label--code"]]: CODE_KINDS.has(node.kind)
					}
				)}>
					{label}
				</span>
				{facts && <span className={projectsStyles.map__facts}>{facts}</span>}
				{warning && <span className={projectsStyles.map__warning}>{warning}</span>}
				{failure && (
					<span className={clsx(
						projectsStyles.map__warning,
						projectsStyles["map__warning--danger"]
					)}>
						{failure}
					</span>
				)}
			</span>
		</button>
	);
}

Node.displayName = "Projects.MapNode";

const Cylinder: React.FC<{
	node: MapNode;
	rows: string[];
	isDim: boolean;
	isActive: boolean;
	nodeRef: (element: HTMLButtonElement | null) => void;
	onHover: (id: string | null) => void;
	onOpen: (node: MapNode) => void;
	minHeight?: number;
	mark?: ChangeMark;
	rowMarks?: Map<string, ChangeMark>;
}> = ({ node, rows, isDim, isActive, nodeRef, onHover, onOpen, minHeight, mark, rowMarks }) => {
	const { t } = useTranslation();
	const title = node.id === DATABASE_ID ? t("projects.map.database") : node.kind === "computer" || node.kind === "gpu" || node.kind === "torrent" ? t(`projects.map.kinds.${node.kind}`) : node.label;
	const facts = node.id === DATABASE_ID ? rows : [detailOf(node, t) ?? t(`projects.map.kinds.${node.kind}`)];
	const warning = node.isClosed ? t("projects.map.closed") : null;

	return (
		<button
			ref={nodeRef}
			type="button"
			disabled={!node.file}
			data-map-node={node.id}
			data-map-file={node.file ?? undefined}
			data-map-line={node.line ?? 1}
			className={clsx(
				projectsStyles.map__cylinder,
				projectsStyles[`map__cylinder--${node.id === DATABASE_ID ? "database" : node.kind}`],
				{
					[projectsStyles["map__cylinder--dim"]]: isDim,
					[projectsStyles["map__cylinder--active"]]: isActive,
					[projectsStyles[`map__cylinder--${mark}`]]: !!mark
				}
			)}
			style={minHeight ? { minHeight } : undefined}
			onMouseEnter={() => onHover(node.id)}
			onMouseLeave={() => onHover(null)}
			onFocus={() => onHover(node.id)}
			onBlur={() => onHover(null)}
			onClick={() => onOpen(node)}
		>
			<span className={clsx(
				projectsStyles.map__label,
				{
					[projectsStyles["map__label--code"]]: node.id !== DATABASE_ID
				}
			)}>
				{title}
			</span>
			{facts.map(fact => (
				<span
					key={fact}
					className={clsx(
						projectsStyles.map__row,
						{
							[projectsStyles[`map__row--${rowMarks?.get(fact)}`]]: !!rowMarks?.get(fact)
						}
					)}
				>
					{fact}
				</span>
			))}
			{warning && <span className={projectsStyles.map__warning}>{warning}</span>}
		</button>
	);
}

Cylinder.displayName = "Projects.MapCylinder";

export const Map: React.FC<{ project: Project; onOpen: (file: string, line: number) => void }> = ({ project, onOpen }) => {
	const { t } = useTranslation();
	const [map, setMap] = useState<ProjectMapView | null>(null);
	const [isDiff, setIsDiff] = useState(false);
	const [isFailed, setIsFailed] = useState(false);
	const [hovered, setHoveredNow] = useState<string | null>(null);
	const hoverTimerRef = useRef<number | null>(null);
	const setHovered = (id: string | null) => {
		if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
		hoverTimerRef.current = null;
		if (id !== null) {
			setHoveredNow(id);
			return;
		}
		hoverTimerRef.current = window.setTimeout(() => {
			hoverTimerRef.current = null;
			setHoveredNow(null);
		}, HOVER_LEAVE_MS);
	}
	const [lines, setLines] = useState<Line[]>([]);
	const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
	const [isDragging, setIsDragging] = useState(false);
	const viewportRef = useRef<HTMLDivElement>(null);
	const sceneRef = useRef<HTMLDivElement>(null);
	const nodeRefs = useRef(new globalThis.Map<string, HTMLElement>());
	const cellRefs = useRef(new globalThis.Map<string, HTMLElement>());
	const pagesRef = useRef<HTMLDivElement | null>(null);
	const [mapView, setMapView] = useState<MapView>("schema");
	const [modules, setModules] = useState<ProjectModules | null>(null);
	const [moduleHover, setModuleHover] = useState<{ module?: string; key?: string } | null>(null);
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const [flows, setFlows] = useState<ProjectFlows | null>(null);
	const [flowId, setFlowId] = useState<string | null>(null);
	const [isUnknownOpen, setIsUnknownOpen] = useState(false);
	const orderedFlows = useMemo(() => [...(flows?.flows ?? [])].sort((left, right) => Number(left.id.startsWith("job:")) - Number(right.id.startsWith("job:"))), [flows]);
	const flow = orderedFlows.find(item => item.id === flowId) ?? orderedFlows[0] ?? null;
	const isMovedRef = useRef(false);
	const alignedRef = useRef<object | null>(null);
	const dragRef = useRef<Drag | null>(null);
	const skipClickUntilRef = useRef(0);
	const changes = hasMapChanges(map?.changes) ? map?.changes ?? null : null;
	const isDiffShown = isDiff && !!changes && mapView === "schema";
	const schema = useMemo<Schema | null>(() => (map ? schemaOf(isDiffShown && changes ? withRemoved(map, changes) : map) : null), [map, isDiffShown, changes]);
	const marks = useMemo(() => (map && isDiffShown && changes ? marksOf(map, changes) : null), [map, isDiffShown, changes]);
	const columnRefs = useRef<(HTMLDivElement | null)[]>([]);
	const graphEdges = useMemo(() => schema?.edges ?? [], [schema]);
	const heights = useMemo(() => {
		if (!schema?.grid) return new globalThis.Map([...portsNeeded(graphEdges)].map(([id, count]) => [id, count > 1 ? count * PORT_GAP + 16 : 0]));
		const degree = new globalThis.Map<string, number>();
		const pages = new Set(schema.interface.map(node => node.id));
		for (const edge of graphEdges) for (const id of [edge.from, edge.to]) if (!pages.has(id)) degree.set(id, (degree.get(id) ?? 0) + 1);
		return new globalThis.Map([...degree].map(([id, count]) => [id, count > 1 ? count * PORT_GAP + 16 : 0]));
	}, [graphEdges, schema]);
	const chain = useMemo(() => (hovered ? chainOf(graphEdges, hovered) : null), [graphEdges, hovered]);
	const touched = useMemo(() => (modules ? touchedBy(modules, moduleHover) : null), [modules, moduleHover]);
	const moduleOrder = useMemo(() => {
		if (!modules) return null;
		const columns = MODULE_COLUMNS.map(column => column.frames.map(frame => modules.modules.filter(module => frame.kinds.includes(module.kind)).map(module => module.id)));
		return orderColumns(columns, modules.links);
	}, [modules]);
	const moduleHeights = useMemo(() => {
		if (!modules) return new globalThis.Map<string, number>();
		const kindOf = new globalThis.Map(modules.modules.map(module => [module.id, module.kind]));
		const columnOf = (id: string) => moduleColumnOf(kindOf.get(id) ?? "module");
		const across = modules.links.filter(link => columnOf(link.from) < columnOf(link.to)).map(link => ({ ...link, label: null }));
		return new globalThis.Map([...portsNeeded(across)].map(([id, count]) => [id, count > 1 ? count * PORT_GAP + 16 : 0]));
	}, [modules]);

	useEffect(() => {
		if (mapView !== "modules") return;
		let isActive = true;
		projectsApi.modules(project.id).then(found => {
			if (isActive) setModules(found);
		}, () => {
			if (isActive) setIsFailed(true);
		});
		return () => {
			isActive = false;
		}
	}, [mapView, project.id, project.version]);

	useEffect(() => {
		if (mapView !== "flows") return;
		let isActive = true;
		projectsApi.flows(project.id).then(found => {
			if (isActive) setFlows(found);
		}, () => {
			if (isActive) setIsFailed(true);
		});
		return () => {
			isActive = false;
		}
	}, [mapView, project.id, project.version]);

	useEffect(() => {
		let isActive = true;
		setIsFailed(false);
		projectsApi.map(project.id).then(found => {
			if (isActive) setMap(found);
		}, () => {
			if (isActive) setIsFailed(true);
		});
		return () => {
			isActive = false;
		}
	}, [project.id, project.version]);

	const fit = () => {
		const viewport = viewportRef.current;
		const scene = sceneRef.current;
		if (!viewport || !scene || scene.offsetWidth === 0) return;
		const whole = Math.min(1, (viewport.clientWidth - FIT_PADDING) / scene.offsetWidth, (viewport.clientHeight - FIT_PADDING) / scene.offsetHeight);
		const scale = clampScale(Math.max(whole, FIT_MIN_SCALE));
		const width = scene.offsetWidth * scale;
		const height = scene.offsetHeight * scale;
		setView({ scale, x: width > viewport.clientWidth ? 0 : (viewport.clientWidth - width) / 2, y: height > viewport.clientHeight ? 0 : (viewport.clientHeight - height) / 2 });
	}

	const zoomAt = (factor: number, pointX: number, pointY: number) => {
		isMovedRef.current = true;
		setView(current => {
			const scale = clampScale(current.scale * factor);
			const ratio = scale / current.scale;
			return { scale, x: pointX - (pointX - current.x) * ratio, y: pointY - (pointY - current.y) * ratio }
		});
	}

	const zoomCenter = (factor: number) => {
		const viewport = viewportRef.current;
		if (viewport) zoomAt(factor, viewport.clientWidth / 2, viewport.clientHeight / 2);
	}

	useEffect(() => {
		viewportRef.current?.dispatchEvent(new Event("scroll"));
	}, [view]);

	useEffect(() => () => {
		if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
	}, []);

	useLayoutEffect(() => {
		const scene = sceneRef.current;
		const viewport = viewportRef.current;
		if (!scene || !viewport || !schema || (mapView === "modules" && (!modules || !moduleOrder)) || (mapView === "flows" && !flow)) return;
		const align = (target: object, columns: string[][], edges: { from: string; to: string }[]) => {
			if (alignedRef.current === target) return;
			alignedRef.current = target;
			const near = neighboursOf(edges);
			const columnOf = new globalThis.Map(columns.flatMap((ids, index) => ids.map(id => [id, index] as const)));
			const centerOf = (id: string) => {
				const element = nodeRefs.current.get(id);
				return element ? offsetIn(element, scene).y + element.offsetHeight / 2 : null;
			}
			const holderOf = (element: HTMLElement): HTMLElement => {
				const frame = element.parentElement;
				if (!frame || !frame.classList.contains(projectsStyles.map__frame)) return element;
				const first = [...frame.children].find(child => !child.classList.contains(projectsStyles.map__frame_title));
				return first === element ? frame : element;
			}
			for (const id of columnOf.keys()) {
				const element = nodeRefs.current.get(id);
				if (!element) continue;
				element.style.marginTop = "";
				holderOf(element).style.marginTop = "";
			}
			for (const ids of columns) {
				for (const id of ids) {
					const element = nodeRefs.current.get(id);
					const others = (near.get(id) ?? []).filter(other => columnOf.get(other) !== columnOf.get(id));
					if (!element || others.length === 0 || others.length > ALIGN_MAX_LINKS) continue;
					const centers = others.flatMap(other => centerOf(other) ?? []);
					const own = centerOf(id);
					if (centers.length === 0 || own === null) continue;
					const shift = median(centers) - own;
					if (shift > 1) holderOf(element).style.marginTop = `${shift}px`;
				}
			}
		}
		const measure = () => {
			if (mapView === "flows") {
				alignedRef.current = null;
				setLines([]);
				return;
			}
			const boxOf = (id: string) => {
				const element = nodeRefs.current.get(id);
				if (!element) return null;
				const at = offsetIn(element, scene);
				return { left: at.x, right: at.x + element.offsetWidth, top: at.y, bottom: at.y + element.offsetHeight }
			}
			const columnBox = (index: number) => {
				const element = columnRefs.current[index];
				if (!element) return null;
				const at = offsetIn(element, scene);
				return { left: at.x, right: at.x + element.offsetWidth }
			}
			if (mapView === "modules" && modules && moduleOrder) {
				align(moduleOrder, MODULES_ALIGNED.map(index => moduleOrder[index].flatMap(list => list.ids)), modules.links);
				const kindOf = new globalThis.Map(modules.modules.map(module => [module.id, module.kind]));
				const columnOf = (id: string) => moduleColumnOf(kindOf.get(id) ?? "module");
				const links = modules.links.map(link => ({ from: link.from, to: link.to, kind: link.kind, label: link.kind === "calls" ? callsLabelOf(link.names) : linkLabelOf(link.kind, link.names, t("projects.map.modules.cycle")) }));
				const across = links.filter(link => columnOf(link.from) < columnOf(link.to));
				const routed: Line[] = routeEdges(across, boxOf, edge => {
					const from = columnOf(edge.from);
					const left = columnBox(from);
					const right = columnBox(columnOf(edge.to));
					return left && right ? { key: String(from), left: left.right, right: right.left } : null;
				});
				const loops: Line[] = links.filter(link => columnOf(link.from) >= columnOf(link.to)).flatMap((link, index): Line[] => {
					const a = boxOf(link.from);
					const b = boxOf(link.to);
					if (!a || !b) return [];
					const lane = Math.max(a.right, b.right) + 24 + (index % 6) * 12;
					const y1 = (a.top + a.bottom) / 2 + (index % 2 === 0 ? -8 : 8);
					const y2 = (b.top + b.bottom) / 2 + (index % 2 === 0 ? -8 : 8);
					const turn = Math.sign(y2 - y1) || 1;
					if (columnOf(link.from) > columnOf(link.to)) {
						const middle = (a.left + b.right) / 2 + ((index % 3) - 1) * 10;
						const radius = Math.min(8, Math.abs(y2 - y1) / 2);
						return [{
							key: `${link.from}>${link.to}>${link.kind}`, kind: link.kind, label: link.label,
							d: `M ${a.left} ${y1} H ${middle + radius} Q ${middle} ${y1} ${middle} ${y1 + turn * radius} V ${y2 - turn * radius} Q ${middle} ${y2} ${middle - radius} ${y2} H ${b.right + 6}`,
							labelX: b.right + 8, labelY: y2, endX: b.right, endY: y2, isBack: true
						}];
					}
					return [{
						key: `${link.from}>${link.to}>${link.kind}`, kind: link.kind, label: link.label,
						d: `M ${a.right} ${y1} H ${lane - 8} Q ${lane} ${y1} ${lane} ${y1 + turn * 8} V ${y2 - turn * 8} Q ${lane} ${y2} ${lane - 8} ${y2} H ${b.right + 6}`,
						labelX: a.right + 8, labelY: y1, endX: b.right, endY: y2, isLoop: true
					}];
				});
				setLines([...routed, ...loops]);
				return;
			}
			if (schema.grid) {
				const grid = schema.grid;
				const placeOf = (id: string) => {
					const cell = grid.cellOf(id);
					const element = cell ? cellRefs.current.get(cell.key) : null;
					if (!cell || !element) return null;
					const at = offsetIn(element, scene);
					return { column: cell.column, row: cell.row, box: { left: at.x, right: at.x + element.offsetWidth, top: at.y, bottom: at.y + element.offsetHeight } }
				}
				const pageIds = new Set(schema.interface.map(node => node.id));
				const pages = pagesRef.current;
				const pagesBottom = pages ? offsetIn(pages, scene).y + pages.offsetHeight : 0;
				setLines(routeGrid(schema.edges, boxOf, placeOf, id => pageIds.has(id), pagesBottom));
				return;
			}
			align(schema, SCHEMA_ALIGNED.map(index => index === 0 ? schema.interface.map(node => node.id) : [...schema.data, ...schema.outside].map(node => node.id)), schema.edges);
			const forward = schema.edges.filter(edge => schema.columnOf(edge.from) <= schema.columnOf(edge.to));
			const backward = schema.edges.filter(edge => schema.columnOf(edge.from) > schema.columnOf(edge.to));
			const routedForward: Line[] = routeEdges(forward, boxOf, edge => {
				const from = schema.columnOf(edge.from);
				const left = columnBox(from);
				const right = columnBox(schema.columnOf(edge.to));
				return left && right ? { key: String(from), left: left.right, right: right.left } : null;
			});
			const columnBottom = (index: number) => {
				const element = columnRefs.current[index];
				return element ? offsetIn(element, scene).y + element.offsetHeight : null;
			}
			const routedBack = backward.flatMap((edge, index): Line[] => {
				const a = boxOf(edge.from);
				const b = boxOf(edge.to);
				const near = columnBox(schema.columnOf(edge.to));
				const far = columnBox(schema.columnOf(edge.from));
				const bottoms = [columnBottom(schema.columnOf(edge.to)), columnBottom(schema.columnOf(edge.from))].flatMap(value => value ?? []);
				if (!a || !b || !near || !far || bottoms.length === 0) return [];
				const y1 = a.bottom - BACK_EXIT;
				const y2 = (b.top + b.bottom) / 2;
				const right = far.right + BACK_MARGIN + index * BACK_LANE_GAP;
				const left = near.left - BACK_MARGIN - index * BACK_LANE_GAP;
				const bottom = Math.max(...bottoms) + BACK_MARGIN + index * BACK_LANE_GAP;
				const r = BACK_RADIUS;
				const d = [
					`M ${a.right} ${y1}`,
					`H ${right - r}`,
					`Q ${right} ${y1} ${right} ${y1 + r}`,
					`V ${bottom - r}`,
					`Q ${right} ${bottom} ${right - r} ${bottom}`,
					`H ${left + r}`,
					`Q ${left} ${bottom} ${left} ${bottom - r}`,
					`V ${y2 + r}`,
					`Q ${left} ${y2} ${left + r} ${y2}`,
					`H ${b.left - 6}`
				].join(" ");
				return [{ key: `${edge.from}>${edge.to}>${edge.kind}`, kind: edge.kind, label: edge.label, d, labelX: a.right + 8, labelY: y1, endX: b.left, endY: y2 }];
			});
			setLines([...routedForward, ...routedBack]);
		}
		const settle = () => {
			measure();
			if (!isMovedRef.current) fit();
		}
		isMovedRef.current = false;
		settle();
		const observer = new ResizeObserver(settle);
		observer.observe(scene);
		observer.observe(viewport);
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const box = viewport.getBoundingClientRect();
			if (event.ctrlKey || event.metaKey) {
				zoomAt(Math.exp(-event.deltaY * 0.0025), event.clientX - box.left, event.clientY - box.top);
				return;
			}
			isMovedRef.current = true;
			setView(current => ({ ...current, x: current.x - event.deltaX, y: current.y - event.deltaY }));
		}
		viewport.addEventListener("wheel", onWheel, { passive: false });
		return () => {
			observer.disconnect();
			viewport.removeEventListener("wheel", onWheel);
		}
	}, [schema, mapView, modules, moduleOrder, flow]);

	if (isFailed) return <NoticeWidget tone="warning">{t("projects.map.failed")}</NoticeWidget>;

	const isModules = mapView === "modules";
	const isFlows = mapView === "flows";
	const litKeys = isModules ? touched?.links ?? new Set<string>() : new Set([...(chain?.edges ?? [])].map(edge => `${edge.from}>${edge.to}>${edge.kind}`));
	const isFocused = isModules ? !!touched : !!chain;
	const isShown = (line: Line) => !isModules || !line.isLoop || line.kind === "cycle" || litKeys.has(line.key);

	return (
		<CardWidget
			title={t("projects.map.title")}
			className={projectsStyles.projects__wide}
			action={(
				<span className={projectsStyles.map__legend}>
					{(isFlows ? ["calls", "reads", "writes", "sends", "back", "error"] : isModules ? ["imports", "calls", "cycle"] : EDGE_KINDS.filter(kind => map?.edges.some(edge => edge.kind === kind))).map(kind => (
						<span
							key={kind}
							className={projectsStyles.map__key}
						>
							<span className={clsx(
								projectsStyles.map__swatch,
								projectsStyles[`map__swatch--${kind}`]
							)} />
							{t(isFlows ? `projects.map.flows.edges.${kind}` : isModules ? `projects.map.modules.edges.${kind}` : `projects.map.edges.${kind}`)}
						</span>
					))}
				</span>
			)}
		>
			{!map ? (
				<SkeletonWidget
					height={260}
					rounded="12px"
				/>
			) : map.nodes.length === 0 ? (
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={projectsStyles.map__empty}
				>
					{t("projects.map.empty")}
				</StyledTextWidget>
			) : (
				<TooltipWidget
					text={t("projects.map.title")}
					anchorSelector="[data-map-file]"
					textOf={anchor => t("projects.map.open", { file: anchor.dataset.mapFile ?? "", line: anchor.dataset.mapLine ?? "1" })}
					className={projectsStyles.map__tip}
				>
					<div
						ref={viewportRef}
						className={clsx(
							projectsStyles.map,
							{
								[projectsStyles["map--dragging"]]: isDragging
							}
						)}
						style={{ backgroundSize: `${GRID_SIZE * view.scale}px ${GRID_SIZE * view.scale}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
						onPointerDown={event => {
							if (event.button !== 0) return;
							dragRef.current = {
								startX: event.clientX, startY: event.clientY, pointer: event.pointerId, isMoving: false, from: view
							}
						}}
						onPointerMove={event => {
							const drag = dragRef.current;
							if (!drag) return;
							const deltaX = event.clientX - drag.startX;
							const deltaY = event.clientY - drag.startY;
							if (!drag.isMoving && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return;
							if (!drag.isMoving) {
								drag.isMoving = true;
								isMovedRef.current = true;
								setIsDragging(true);
								try {
									event.currentTarget.setPointerCapture(drag.pointer);
								} catch {
									drag.pointer = -1;
								}
							}
							setView({ ...drag.from, x: drag.from.x + deltaX, y: drag.from.y + deltaY });
						}}
						onPointerUp={() => {
							if (dragRef.current?.isMoving) skipClickUntilRef.current = performance.now() + 300;
							dragRef.current = null;
							setIsDragging(false);
						}}
						onPointerCancel={() => {
							dragRef.current = null;
							setIsDragging(false);
						}}
						onClickCapture={event => {
							if (performance.now() > skipClickUntilRef.current) return;
							skipClickUntilRef.current = 0;
							event.stopPropagation();
							event.preventDefault();
						}}
					>
						<div
							ref={sceneRef}
							className={projectsStyles.map__scene}
							style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
						>
							<svg
								aria-hidden
								className={projectsStyles.map__lines}
								width={1}
								height={1}
							>
								{lines.filter(isShown).map(line => (
									<path
										key={line.key}
										d={line.d}
										className={clsx(
											projectsStyles.map__line,
											projectsStyles[`map__line--${line.kind}`],
											{
												[projectsStyles["map__line--lit"]]: litKeys.has(line.key),
												[projectsStyles["map__line--dim"]]: isFocused && !litKeys.has(line.key),
												[projectsStyles[`map__line--${marks?.lines.get(line.key)}`]]: !!marks?.lines.get(line.key)
											}
										)}
									/>
								))}
								{lines.filter(line => line.endX !== undefined && line.endY !== undefined && isShown(line)).map(line => (
									<path
										key={`${line.key}:arrow`}
										d={line.arrow === "up" ? `M ${line.endX} ${line.endY} l -4 7 h 8 z` : line.arrow === "down" ? `M ${line.endX} ${line.endY} l -4 -7 h 8 z` : `M ${line.endX} ${line.endY} l ${line.arrow === "left" || line.isLoop || line.isBack ? 7 : -7} -4 v 8 z`}
										className={clsx(
											projectsStyles.map__arrow,
											projectsStyles[`map__arrow--${line.kind}`],
											{
												[projectsStyles["map__line--dim"]]: isFocused && !litKeys.has(line.key),
												[projectsStyles[`map__arrow--${marks?.lines.get(line.key)}`]]: !!marks?.lines.get(line.key)
											}
										)}
									/>
								))}
							</svg>
							{lines.filter(line => line.label && isShown(line)).map(line => (
								<span
									key={`${line.key}:label`}
									className={clsx(
										projectsStyles.map__edge,
										projectsStyles[`map__edge--${line.kind}`],
										{
											[projectsStyles["map__edge--dim"]]: isFocused && !litKeys.has(line.key),
											[projectsStyles["map__edge--end"]]: !!line.isLabelEnd
										}
									)}
									style={{ left: line.labelX, top: line.labelY }}
								>
									{line.label}
								</span>
							))}
								{isModules && modules && moduleOrder && MODULE_COLUMNS.map((column, index) => (
									<div
										key={index}
										ref={element => {
											columnRefs.current[index] = element;
										}}
										className={clsx(
											projectsStyles.map__lane,
											projectsStyles["map__lane--modules"]
										)}
									>
										{column.frames.map((frame, frameIndex) => {
											const members = (moduleOrder[index].find(list => list.index === frameIndex)?.ids ?? []).flatMap(id => modules.modules.find(module => module.id === id) ?? []);
											if (members.length === 0) return null;
											return (
												<div
													key={frame.key}
													className={projectsStyles.map__frame}
												>
													<span className={projectsStyles.map__frame_title}>{t(`projects.map.modules.frames.${frame.key}`)}</span>
													{members.map(module => (
														<ModuleCard
															key={module.id}
															module={module}
															isDim={!!touched && !touched.modules.has(module.id)}
															isExpanded={expanded.has(module.id)}
															minHeight={moduleHeights.get(module.id)}
															litKey={moduleHover?.key ?? null}
															cardRef={element => {
																if (element) nodeRefs.current.set(module.id, element);
																else nodeRefs.current.delete(module.id);
															}}
															onToggle={() => setExpanded(current => {
																const next = new Set(current);
																if (next.has(module.id)) next.delete(module.id);
																else next.add(module.id);
																return next;
															})}
															onHover={setModuleHover}
															onOpen={onOpen}
														/>
													))}
												</div>
											);
										})}
									</div>
								))}
								{isFlows && flow && (
									<FlowView
										flow={flow}
										onOpen={onOpen}
									/>
								)}
								{mapView === "schema" && schema && (() => {
									const card = (node: MapNode) => (
										<Node
											key={node.id}
											node={node}
											isDim={!!chain && !chain.nodes.has(node.id)}
											isActive={hovered === node.id}
											minHeight={heights.get(node.id)}
											mark={marks?.nodes.get(node.id)}
											nodeRef={element => {
												if (element) nodeRefs.current.set(node.id, element);
												else nodeRefs.current.delete(node.id);
											}}
											onHover={setHovered}
											onOpen={opened => opened.file && marks?.nodes.get(opened.id) !== "removed" && onOpen(opened.file, opened.line ?? 1)}
										/>
									);
									const frame = (title: React.ReactNode, children: React.ReactNode, isInner = false, key?: string) => (
										<div
											key={key}
											className={clsx(
												projectsStyles.map__frame,
												{
													[projectsStyles["map__frame--inner"]]: isInner
												}
											)}
										>
											<span className={projectsStyles.map__frame_title}>{title}</span>
											{children}
										</div>
									);
									const cylinder = (node: MapNode) => (
										<Cylinder
											key={node.id}
											node={node}
											rows={[]}
											isDim={!!chain && !chain.nodes.has(node.id)}
											isActive={hovered === node.id}
											minHeight={heights.get(node.id)}
											mark={marks?.nodes.get(node.id)}
											nodeRef={element => {
												if (element) nodeRefs.current.set(node.id, element);
												else nodeRefs.current.delete(node.id);
											}}
											onHover={setHovered}
											onOpen={opened => opened.file && marks?.nodes.get(opened.id) !== "removed" && onOpen(opened.file, opened.line ?? 1)}
										/>
									);
									const side = (node: MapNode) => (node.kind === "table" || node.kind === "store" || node.kind === "volume" || node.kind === "remote" ? cylinder(node) : card(node));
									const cellTitle = (cell: GridCell) => (cell.kind === "data" ? t("projects.map.columns.data") : cell.kind === "outside" ? t("projects.map.columns.outside") : cell.title ? <code>{cell.title}</code> : t("projects.map.missing-group"));
									if (schema.grid) return (
										<div className={projectsStyles.map__stack}>
											{schema.interface.length > 0 && (
												<div
													ref={pagesRef}
													className={projectsStyles.map__pages}
												>
													{frame(t("projects.map.columns.interface"), <div className={projectsStyles.map__pages_row}>{schema.interface.map(card)}</div>)}
												</div>
											)}
											<div
												className={projectsStyles.map__grid}
												style={{ gridTemplateColumns: `repeat(${schema.grid.columns}, max-content)` }}
											>
												{schema.grid.cells.map(cell => (
													<div
														key={cell.key}
														ref={element => {
															if (element) cellRefs.current.set(cell.key, element);
															else cellRefs.current.delete(cell.key);
														}}
														className={projectsStyles.map__cell}
														style={{ gridColumn: cell.column + 1, gridRow: cell.row + 1 }}
													>
														{frame(cellTitle(cell), (
															<div className={projectsStyles.map__cell_body}>
																{cell.nodes.length > 0 && <div className={projectsStyles.map__cell_logic}>{cell.nodes.map(card)}</div>}
																{cell.data.length > 0 && <div className={projectsStyles.map__cell_data}>{cell.data.map(side)}</div>}
															</div>
														), cell.kind === "module")}
													</div>
												))}
											</div>
										</div>
									);
									return (
										<>
											<div
												ref={element => {
													columnRefs.current[0] = element;
												}}
												className={projectsStyles.map__lane}
											>
												{schema.interface.length > 0 && frame(t("projects.map.columns.interface"), schema.interface.map(card))}
											</div>
											<div
												ref={element => {
													columnRefs.current[1] = element;
												}}
												className={clsx(
													projectsStyles.map__lane,
													projectsStyles["map__lane--wide"]
												)}
											>
												{schema.groups.length > 0 && frame(t("projects.map.columns.logic"), schema.groups.map(group => frame(
													group.title ? <code>{group.title}</code> : t("projects.map.missing-group"),
													group.nodes.map(card),
													true,
													group.key
												)))}
											</div>
											<div
												ref={element => {
													columnRefs.current[2] = element;
												}}
												className={projectsStyles.map__lane}
											>
												{schema.data.length > 0 && frame(t("projects.map.columns.data"), schema.data.map(node => (
													<Cylinder
														key={node.id}
														node={node}
														rows={schema.rows[node.id] ?? []}
														isDim={!!chain && !chain.nodes.has(node.id)}
														isActive={hovered === node.id}
														minHeight={heights.get(node.id)}
														mark={node.id === DATABASE_ID ? undefined : marks?.nodes.get(node.id)}
														rowMarks={node.id === DATABASE_ID ? marks?.tables : undefined}
														nodeRef={element => {
															if (element) nodeRefs.current.set(node.id, element);
															else nodeRefs.current.delete(node.id);
														}}
														onHover={setHovered}
														onOpen={opened => opened.file && marks?.nodes.get(opened.id) !== "removed" && onOpen(opened.file, opened.line ?? 1)}
													/>
												)))}
												{schema.outside.length > 0 && frame(t("projects.map.columns.outside"), schema.outside.map(card))}
											</div>
										</>
									);
								})()}
						</div>
						<div
							className={projectsStyles.map__controls}
							onPointerDown={event => event.stopPropagation()}
						>
							{(["schema", "modules", "flows"] as MapView[]).map(value => (
								<button
									key={value}
									type="button"
									aria-pressed={mapView === value}
									className={clsx(
										projectsStyles.map__control,
										projectsStyles["map__control--wide"],
										{
											[projectsStyles["map__control--on"]]: mapView === value
										}
									)}
									onClick={() => {
										setHoveredNow(null);
										setModuleHover(null);
										setLines([]);
										setMapView(value);
									}}
								>
									{t(`projects.map.views.${value}`)}
								</button>
							))}
							<RevealWidget
								isOpen={mapView === "schema" && !!changes}
								isHorizontal
							>
								<div
									className={clsx(
										projectsStyles.map__picker,
										projectsStyles["map__picker--fit"]
									)}
								>
									<span className={projectsStyles.map__divider} />
									<button
										type="button"
										aria-pressed={isDiff}
										className={clsx(
											projectsStyles.map__control,
											projectsStyles["map__control--wide"],
											{
												[projectsStyles["map__control--on"]]: isDiff
											}
										)}
										onClick={() => {
											setHoveredNow(null);
											setLines([]);
											setIsDiff(current => !current);
										}}
									>
										{t("projects.map.changes.toggle", { count: changes ? changeCount(changes) : 0 })}
									</button>
								</div>
							</RevealWidget>
							<RevealWidget
								isOpen={isFlows && orderedFlows.length > 0}
								isHorizontal
							>
								<div className={projectsStyles.map__picker}>
									<span className={projectsStyles.map__divider} />
									<SelectOptionWidget
										label={t("projects.map.flows.choose")}
										options={orderedFlows.map(item => ({ value: item.id, label: item.id.startsWith("job:") ? `${t("projects.map.kinds.job")} · ${item.title}` : item.title }))}
										value={flow?.id ?? ""}
										onChange={value => {
											isMovedRef.current = false;
											setFlowId(value);
										}}
									/>
								</div>
							</RevealWidget>
							<span className={projectsStyles.map__divider} />
							<TooltipWidget text={t("projects.map.zoom-out")}>
								<button
									type="button"
									aria-label={t("projects.map.zoom-out")}
									className={projectsStyles.map__control}
									disabled={view.scale <= MIN_SCALE}
									onClick={() => zoomCenter(1 / ZOOM_STEP)}
								>
									−
								</button>
							</TooltipWidget>
							<span className={projectsStyles.map__zoom}>{Math.round(view.scale * 100)}%</span>
							<TooltipWidget text={t("projects.map.zoom-in")}>
								<button
									type="button"
									aria-label={t("projects.map.zoom-in")}
									className={projectsStyles.map__control}
									disabled={view.scale >= MAX_SCALE}
									onClick={() => zoomCenter(ZOOM_STEP)}
								>
									+
								</button>
							</TooltipWidget>
							<button
								type="button"
								className={clsx(
									projectsStyles.map__control,
									projectsStyles["map__control--wide"]
								)}
								onClick={() => {
									isMovedRef.current = false;
									fit();
								}}
							>
								{t("projects.map.fit")}
							</button>
						</div>
					</div>
				</TooltipWidget>
			)}
			{map && changes && (
				<RevealWidget isOpen={isDiffShown}>
					<div className={projectsStyles.map__unknown}>
						<StyledTextWidget
							size="s12"
							weight="w500"
							className={projectsStyles.map__unknown_hint}
						>
							{changes.since ? t("projects.map.changes.since", { version: changes.since }) : t("projects.map.changes.title")}
						</StyledTextWidget>
						<MapChangesList
							map={map}
							changes={changes}
							onOpen={onOpen}
						/>
					</div>
				</RevealWidget>
			)}
			{map && map.unknown.length > 0 && !isModules && (
				<div className={projectsStyles.map__unknown}>
					<button
						type="button"
						aria-expanded={isUnknownOpen}
						className={projectsStyles.map__unknown_toggle}
						onClick={() => setIsUnknownOpen(current => !current)}
					>
						<span className={projectsStyles.map__unknown_dot} />
						{t("projects.map.unknown.count", { count: map.unknown.length })}
						<span className={clsx(
							projectsStyles.map__unknown_chevron,
							{
								[projectsStyles["map__unknown_chevron--open"]]: isUnknownOpen
							}
						)}>
							›
						</span>
					</button>
					<RevealWidget isOpen={isUnknownOpen}>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={projectsStyles.map__unknown_hint}
						>
							{t("projects.map.unknown.hint")}
						</StyledTextWidget>
						<ul className={projectsStyles.map__unknown_list}>
							{map.unknown.map(item => (
								<li key={`${item.file}:${item.line}:${item.reason}`}>
									<button
										type="button"
										className={projectsStyles.map__unknown_row}
										onClick={() => onOpen(item.file, item.line)}
									>
										<code className={projectsStyles.map__unknown_code}>{item.text}</code>
										<span className={projectsStyles.map__unknown_reason}>{t(`projects.map.unknown.reasons.${item.reason}`)}</span>
										<span className={projectsStyles.map__unknown_place}>{`${item.file.replace(/^src\//, "")}:${item.line}`}</span>
									</button>
								</li>
							))}
						</ul>
					</RevealWidget>
				</div>
			)}
			{map && map.nodes.length > 0 && (
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={projectsStyles.map__note}
				>
					{t("projects.map.note")}
				</StyledTextWidget>
			)}
		</CardWidget>
	);
}

Map.displayName = "Projects.Map";