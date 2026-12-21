import clsx from "clsx";
import React from "react";
import { useTranslation } from "react-i18next";
import projectsStyles from "../projects.module.scss";
import { Flow, FlowActor, FlowStep } from "@/interfaces/project-map.interface";

const COLUMN = 200;
const GAP = 36;
const PAD = 24;
const HEAD = 92;
const ROW = 46;
const SELF_ROW = 56;
const BLOCK_HEAD = 34;
const BLOCK_FOOT = 12;
const SELF_REACH = 200;
const CYLINDERS = new Set(["database", "store", "volume", "remote"]);

type Placed =
	| { type: "message"; key: string; number: number; left: number; width: number; top: number; isLeft: boolean; kind: string; text: string; file: string | null; line: number | null }
	| { type: "self"; key: string; number: number; x: number; top: number; text: string; place: string | null; file: string | null; line: number | null }
	| { type: "block"; key: string; kind: string; condition: string; left: number; top: number; width: number; height: number; depth: number }

const actorsIn = (steps: FlowStep[]): string[] => steps.flatMap(step => (step.type === "block" ? actorsIn(step.steps) : step.type === "self" ? [step.at] : [step.from, step.to]));
const hasSelf = (steps: FlowStep[]): boolean => steps.some(step => step.type === "self" || (step.type === "block" && hasSelf(step.steps)));

export const flowLayoutOf = (flow: Flow) => {
	const index = new Map(flow.actors.map((actor, position) => [actor.id, position]));
	const centerOf = (id: string) => PAD + (index.get(id) ?? 0) * (COLUMN + GAP) + COLUMN / 2;
	const placed: Placed[] = [];
	let number = 0;
	const place = (steps: FlowStep[], top: number, depth: number, path: string): number => {
		let y = top;
		steps.forEach((step, position) => {
			const key = `${path}.${position}`;
			if (step.type === "block") {
				const used = actorsIn(step.steps).map(centerOf);
				const left = Math.min(...used) - 70 + depth * 8;
				const right = Math.max(...used) + (hasSelf(step.steps) ? SELF_REACH : 70) - depth * 8;
				const end = place(step.steps, y + BLOCK_HEAD, depth + 1, key);
				placed.push({ type: "block", key, kind: step.kind, condition: step.condition, left, top: y, width: right - left, height: end - y + BLOCK_FOOT - 6, depth });
				y = end + BLOCK_FOOT;
				return;
			}
			number += 1;
			if (step.type === "self") {
				placed.push({ type: "self", key, number, x: centerOf(step.at), top: y, text: step.text, place: step.place, file: step.file, line: step.line });
				y += SELF_ROW;
				return;
			}
			const a = centerOf(step.from);
			const b = centerOf(step.to);
			placed.push({ type: "message", key, number, left: Math.min(a, b), width: Math.max(1, Math.abs(b - a)), top: y, isLeft: b < a, kind: step.kind, text: step.text, file: step.file, line: step.line });
			y += ROW;
		});
		return y;
	}
	const bottom = place(flow.steps, HEAD + 24, 0, "s");
	const width = PAD * 2 + flow.actors.length * COLUMN + (flow.actors.length - 1) * GAP + SELF_REACH / 2;
	return { placed, width, height: bottom + 32, centerOf }
}

const ActorHead: React.FC<{ actor: FlowActor; left: number }> = ({ actor, left }) => {
	const { t } = useTranslation();
	const label = actor.kind === "database" ? t("projects.map.database")
		: actor.kind === "notify" ? t("projects.map.kinds.notify")
		: actor.kind === "client" ? t("projects.map.flows.client")
		: actor.kind === "site" ? t("projects.map.kinds.site")
		: actor.kind === "torrent" ? t("projects.map.kinds.torrent")
		: actor.label;
	const note = actor.kind === "schedule" ? actor.label : t(`projects.map.flows.actors.${actor.kind}`);
	const title = actor.kind === "schedule" ? t("projects.map.flows.schedule") : label;

	return (
		<div
			className={clsx(
				projectsStyles.flow__actor,
				projectsStyles[`flow__actor--${actor.kind}`],
				{
					[projectsStyles["flow__actor--cylinder"]]: CYLINDERS.has(actor.kind)
				}
			)}
			style={{ left, width: COLUMN }}
		>
			<span className={projectsStyles.flow__actor_label}>{title}</span>
			<span className={projectsStyles.flow__actor_note}>{note}</span>
		</div>
	);
}

ActorHead.displayName = "Projects.FlowActor";

export const FlowView: React.FC<{ flow: Flow; onOpen: (file: string, line: number) => void }> = ({ flow, onOpen }) => {
	const { t } = useTranslation();
	const { placed, width, height, centerOf } = flowLayoutOf(flow);
	const open = (file: string | null, line: number | null) => file && onOpen(file, line ?? 1);

	return (
		<div
			className={projectsStyles.flow}
			style={{ width, height }}
		>
			{flow.actors.map(actor => (
				<React.Fragment key={actor.id}>
					<ActorHead
						actor={actor}
						left={centerOf(actor.id) - COLUMN / 2}
					/>
					<span
						className={projectsStyles.flow__life}
						style={{ left: centerOf(actor.id), top: HEAD, height: height - HEAD - 16 }}
					/>
				</React.Fragment>
			))}
			{placed.filter(item => item.type === "block").map(item => item.type === "block" && (
				<div
					key={item.key}
					className={clsx(
						projectsStyles.flow__block,
						projectsStyles[`flow__block--${item.kind}`]
					)}
					style={{ left: item.left, top: item.top, width: item.width, height: item.height }}
				>
					<span className={projectsStyles.flow__block_tab}>{item.kind === "transaction" ? t("projects.map.flows.transaction") : item.kind}</span>
					<span className={projectsStyles.flow__block_condition}>{item.kind === "transaction" ? t("projects.map.flows.transactionNote") : `[${item.condition === "else" ? t("projects.map.flows.else") : item.condition}]`}</span>
				</div>
			))}
			{placed.map(item => {
				if (item.type === "self") {
					return (
						<button
							key={item.key}
							type="button"
							className={projectsStyles.flow__self}
							style={{ left: item.x, top: item.top }}
							data-map-file={item.file ?? undefined}
							data-map-line={item.line ?? 1}
							onClick={() => open(item.file, item.line)}
						>
							<svg
								aria-hidden
								width="44"
								height="30"
								className={projectsStyles.flow__loop}
							>
								<path d="M 0 2 H 30 Q 40 2 40 12 V 16 Q 40 26 30 26 H 8" />
								<path
									className={projectsStyles.flow__loop_head}
									d="M 0 26 l 8 -4 v 8 z"
								/>
							</svg>
							<span className={projectsStyles.flow__text}>
								<span className={projectsStyles.flow__number}>{item.number}</span>
								<code>{item.text}</code>
								{item.place && <span className={projectsStyles.flow__place}>{item.place}</span>}
							</span>
						</button>
					);
				}
				if (item.type !== "message") return null;
				return (
					<button
						key={item.key}
						type="button"
						className={clsx(
							projectsStyles.flow__message,
							projectsStyles[`flow__message--${item.kind}`],
							{
								[projectsStyles["flow__message--left"]]: item.isLeft
							}
						)}
						style={{ left: item.left, top: item.top, width: item.width }}
						data-map-file={item.file ?? undefined}
						data-map-line={item.line ?? 1}
						onClick={() => open(item.file, item.line)}
					>
						<span className={projectsStyles.flow__text}>
							<span className={projectsStyles.flow__number}>{item.number}</span>
							<code>{item.kind === "back" && ["response", "result", "rows", "row", "value", "files", "data"].includes(item.text) ? t(`projects.map.flows.answers.${item.text}`) : item.text}</code>
						</span>
						<span className={projectsStyles.flow__arrow} />
					</button>
				);
			})}
		</div>
	);
}

FlowView.displayName = "Projects.FlowView";