import { Empty, List, Logo, Note, Row, Schema } from "@/routes/projects/parts/common.parts";
import { Edge } from "@/routes/projects/parts/edge.part";
import { Seo } from "@/routes/projects/parts/seo.part";
import { Interface } from "@/routes/projects/parts/interface.part";
import { Map } from "@/routes/projects/parts/map.part";
import { Field, Limits, SettingsEmpty } from "@/routes/projects/parts/settings.part";
import { Api, Code, Domains, Logs, Permissions } from "@/routes/projects/parts/tabs.parts";
import { Status } from "@/routes/projects/parts/status.part";
import { DetailSkeleton, Skeleton, TabsSkeleton } from "@/routes/projects/parts/skeleton.parts";

export const Projects = { Logo, List, Field, Row, Note, Empty, Interface, Code, Map, Api, Domains, Edge, Seo, Logs, Permissions, Status, Schema, Limits, SettingsEmpty, TabsSkeleton, DetailSkeleton, Skeleton }