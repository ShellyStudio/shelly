import clsx from "clsx";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import routesStyles from "@/routes/routes.module.scss";
import { RealtimeProvider } from "@/context/realtime.context";
import { ApiError, toApiError } from "@/api/http.api";
import { installApi } from "@/api/install.api";
import { islandApi } from "@/api/island.api";
import { ownerApi } from "@/api/owner.api";
import { realtimeApi } from "@/api/realtime.api";
import { serverApi } from "@/api/server.api";
import { sessionApi } from "@/api/session.api";
import { AppLayout } from "@/layout/app.layout";
import { AuthLayout } from "@/layout/auth.layout";
import { UpdateScreen } from "@/layout/updates/updates.layout";
import { useAppUpdates } from "@/hooks/app-updates.use";
import { StorageRoute } from "@/routes/storage/storage.route";
import { TasksRoute } from "@/routes/tasks/tasks.route";
import { OverviewRoute } from "@/routes/overview/overview.route";
import { DevicesRoute } from "@/routes/devices/devices.route";
import { FilesRoute } from "@/routes/files/files.route";
import { JournalRoute } from "@/routes/journal/journal.route";
import { ProjectsRoute } from "@/routes/projects/projects.route";
import { ServerRoute } from "@/routes/server.route";
import { SettingsRoute } from "@/routes/settings/settings.route";
import { SetupRoute } from "@/routes/setup.route";
import { SignInRoute } from "@/routes/sign-in.route";
import { WelcomeRoute } from "@/routes/welcome.route";
import { appApi, Welcome } from "@/api/app.api";
import { ButtonWidget, NoticeWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { localPort } from "@/utils/server/local-server.util";
import { session } from "@/utils/server/session.util";

const EditorRoute = React.lazy(() => import("@/routes/editor/editor.route").then(module => ({ default: module.EditorRoute })));

type Gate = "loading" | "server" | "setup" | "sign-in" | "app" | ApiError;

const NavigateListener: React.FC = () => {
	const navigate = useNavigate();

	useEffect(() => islandApi.onNavigate(path => navigate(path)), [navigate]);

	return null;
}

const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 15_000];

export const App: React.FC = () => {
	const { t } = useTranslation();
	const isSignedIn = useSyncExternalStore(session.subscribe, session.isSignedIn);
	const [server, setServer] = useState<string | null | undefined>(undefined);
	const [isSetUp, setIsSetUp] = useState<boolean | null>(null);
	const [error, setError] = useState<ApiError | null>(null);
	const [isChoosingServer, setIsChoosingServer] = useState(false);
	const [installedKey, setInstalledKey] = useState<string | null>(null);
	const appUpdates = useAppUpdates();
	const [skippedUpdate, setSkippedUpdate] = useState<string | null>(null);
	const criticalUpdate = appUpdates?.available?.isCritical && appUpdates.available.version !== skippedUpdate ? appUpdates.available : null;
	const [welcome, setWelcome] = useState<Welcome | null | undefined>(undefined);

	useEffect(() => {
		void appApi.welcome().then(value => setWelcome(value?.isNeeded ? value : null), () => setWelcome(null));
	}, []);

	const attemptRef = useRef(0);
	const [stoppedPort, setStoppedPort] = useState<number | null>(null);
	const [isStarting, setIsStarting] = useState(false);
	const [startError, setStartError] = useState<string | null>(null);

	const load = useCallback(async (canLocate = true): Promise<void> => {
		try {
			const address = await serverApi.address();
			setServer(address);
			if (!address) {
				setError(null);
				return;
			}
			const [state, signedIn] = await Promise.all([ownerApi.state(), sessionApi.isSignedIn()]);
			attemptRef.current = 0;
			setError(null);
			setIsSetUp(state.isSetUp);
			session.set(signedIn);
		} catch (caught) {
			const failure = toApiError(caught);
			if (canLocate && failure.code === "network" && attemptRef.current % 4 === 0 && await serverApi.locate()) return load(false);
			attemptRef.current++;
			setError(failure);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	useEffect(() => {
		if (!error) return;
		const timer = setTimeout(() => void load(), RETRY_DELAYS_MS[Math.min(attemptRef.current - 1, RETRY_DELAYS_MS.length - 1)]);
		return () => clearTimeout(timer);
	}, [error, load]);

	useEffect(() => {
		const port = error?.code === "network" ? localPort(server) : null;
		if (port === null) {
			setStoppedPort(null);
			return;
		}
		void installApi.localState().then(state => setStoppedPort(state.isInstalled && !state.isRunning ? port : null), () => setStoppedPort(null));
	}, [error, server]);

	const startLocal = async (port: number) => {
		setIsStarting(true);
		setStartError(null);
		try {
			await installApi.startLocal(port);
			await load();
		} catch (caught) {
			setStartError(errorMessage(caught));
		} finally {
			setIsStarting(false);
		}
	}

	useEffect(() => {
		if (isSignedIn) setIsSetUp(true);
	}, [isSignedIn]);

	useEffect(() => realtimeApi.onSessionEnded(() => session.set(false)), []);

	const connected = (address: string) => {
		if (address !== server) {
			session.set(false);
			setIsSetUp(null);
		}
		setIsChoosingServer(false);
		setServer(address);
		void load();
	}

	const switchServer = (key: string) => {
		void serverApi.switch(key).then(connected).catch(() => undefined);
	}

	const gate: Gate = isChoosingServer ? "server" : error ?? (server === undefined ? "loading" : server === null ? "server" : isSetUp === null ? "loading" : !isSetUp ? "setup" : isSignedIn ? "app" : "sign-in");

	if (criticalUpdate) {
		return (
			<UpdateScreen
				update={criticalUpdate}
				onSkip={() => setSkippedUpdate(criticalUpdate.version)}
			/>
		);
	}
	if (welcome === undefined) return null;
	if (welcome) {
		return (
			<WelcomeRoute
				welcome={welcome}
				onDone={() => setWelcome(null)}
			/>
		);
	}
	if (gate === "loading") return null;
	if (gate === "server") {
		return (
			<ServerRoute
				onConnected={connected}
				onSwitch={switchServer}
				onInstalled={installed => {
					setInstalledKey(installed.setupKey);
					connected(installed.address);
				}}
				onForgotCurrent={() => {
					session.set(false);
					setIsSetUp(null);
					setServer(null);
				}}
				server={server}
				onBack={() => setIsChoosingServer(false)}
			/>
		);
	}
	if (gate instanceof ApiError && gate.code === "network" && window.location.pathname.startsWith("/editor/")) {
		return (
			<RealtimeProvider isSignedIn={false}>
				<BrowserRouter>
					<Routes>
						<Route path="editor/:id" element={<React.Suspense fallback={null}><EditorRoute isOffline /></React.Suspense>} />
					</Routes>
				</BrowserRouter>
			</RealtimeProvider>
		);
	}
	if (gate instanceof ApiError && stoppedPort !== null) {
		return (
			<AuthLayout
				screen="connection"
				title={t("connection.local.title")}
				subtitle={t("connection.local.subtitle")}
			>
				{startError && <NoticeWidget tone="warning">{startError}</NoticeWidget>}
				<div className={clsx(
					routesStyles.submit,
					routesStyles["submit--stack"]
				)}>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("connection.local.start")}
						isLoading={isStarting}
						onClick={() => void startLocal(stoppedPort)}
					/>
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t("server.change")}
						isDisabled={isStarting}
						onClick={() => setIsChoosingServer(true)}
					/>
				</div>
			</AuthLayout>
		);
	}
	if (gate instanceof ApiError) {
		return (
			<AuthLayout
				screen="connection"
				title={t("connection.title")}
				subtitle={t("connection.subtitle")}
			>
				<NoticeWidget tone="warning">{errorMessage(gate)}</NoticeWidget>
				<div className={clsx(
					routesStyles.submit,
					routesStyles["submit--stack"]
				)}>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("common.retry")}
						onClick={() => void load()}
					/>
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t("server.change")}
						onClick={() => setIsChoosingServer(true)}
					/>
				</div>
			</AuthLayout>
		);
	}

	return (
		<RealtimeProvider isSignedIn={isSignedIn}>
			<BrowserRouter>
				<NavigateListener />
				<Routes>
					{gate === "setup" && (
						<Route
							path="*"
							element={(
								<SetupRoute
									server={server ?? ""}
									initialKey={installedKey}
									onChangeServer={() => setIsChoosingServer(true)}
									onRestored={() => setIsSetUp(true)}
								/>
							)}
						/>
					)}
					{gate === "sign-in" && (
						<Route
							path="*"
							element={(
								<SignInRoute
									server={server ?? ""}
									onChangeServer={() => setIsChoosingServer(true)}
								/>
							)}
						/>
					)}
					{gate === "app" && <Route path="editor/:id" element={<React.Suspense fallback={null}><EditorRoute /></React.Suspense>} />}
					{gate === "app" && (
						<Route
							element={(
								<AppLayout
									server={server ?? ""}
									onChangeServer={() => setIsChoosingServer(true)}
									onSwitchServer={switchServer}
								/>
							)}
						>
							<Route index element={<OverviewRoute />} />
							<Route path="files" element={<FilesRoute />} />
							<Route path="storage" element={<StorageRoute />} />
							<Route path="projects/:id?/:tab?" element={<ProjectsRoute />} />
							<Route path="devices" element={<DevicesRoute />} />
							<Route path="tasks" element={<TasksRoute />} />
							<Route path="journal" element={<JournalRoute />} />
							<Route path="settings/:section?" element={<SettingsRoute />} />
							<Route path="*" element={<Navigate to="/" replace />} />
						</Route>
					)}
				</Routes>
			</BrowserRouter>
		</RealtimeProvider>
	);
}