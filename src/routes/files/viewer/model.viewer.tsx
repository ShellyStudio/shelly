import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Object3D } from "three";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerTool, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { ResetViewIcon, WireframeIcon } from "./viewer-icons";
import { DOCUMENT_PREVIEW_BYTES, extensionOf } from "@/utils/files/file-preview.util";

type Stats = { triangles: number; materials: number; size: [number, number, number] }

const loadObject = async (bytes: ArrayBuffer, extension: string): Promise<Object3D> => {
	const THREE = await import("three");
	if (extension === "stl") {
		const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
		const geometry = new STLLoader().parse(bytes);
		geometry.rotateX(-Math.PI / 2);
		geometry.computeVertexNormals();
		return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.1, roughness: 0.6 }));
	}
	if (extension === "obj") {
		const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
		const object = new OBJLoader().parse(new TextDecoder("utf-8").decode(bytes));
		object.traverse(child => {
			if (child instanceof THREE.Mesh) child.material = new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.1, roughness: 0.6 });
		});
		return object;
	}
	const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
	return new Promise((resolve, reject) => new GLTFLoader().parse(bytes, "", gltf => resolve(gltf.scene), reject));
}

export const ModelViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const stageRef = useRef<HTMLDivElement>(null);
	const controlsRef = useRef<{ reset: () => void; wireframe: (isOn: boolean) => void } | null>(null);
	const [stats, setStats] = useState<Stats | null>(null);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [isWireframe, setIsWireframe] = useState(false);

	useEffect(() => {
		let isActive = true;
		let cleanup: (() => void) | null = null;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				const THREE = await import("three");
				const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
				const object = await loadObject(bytes, extensionOf(entry.name));
				const stage = stageRef.current;
				if (!isActive || !stage) return;
				const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
				renderer.setPixelRatio(window.devicePixelRatio || 1);
				stage.appendChild(renderer.domElement);
				const scene = new THREE.Scene();
				scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
				const sun = new THREE.DirectionalLight(0xffffff, 2);
				sun.position.set(3, 5, 4);
				scene.add(sun);
				const box = new THREE.Box3().setFromObject(object);
				const center = box.getCenter(new THREE.Vector3());
				const size = box.getSize(new THREE.Vector3());
				const radius = Math.max(size.x, size.y, size.z, 0.001);
				object.position.sub(center);
				object.position.y += size.y / 2;
				scene.add(object);
				const grid = new THREE.GridHelper(radius * 4, 20, 0x666670, 0x3a3a40);
				scene.add(grid);
				const camera = new THREE.PerspectiveCamera(40, 1, radius / 100, radius * 100);
				const controls = new OrbitControls(camera, renderer.domElement);
				const reset = () => {
					camera.position.set(radius * 1.4, radius * 1.1, radius * 1.8);
					controls.target.set(0, size.y / 2, 0);
					controls.update();
				}
				reset();
				let triangles = 0;
				const materials = new Set<string>();
				object.traverse(child => {
					if (!(child instanceof THREE.Mesh)) return;
					const geometry = child.geometry as import("three").BufferGeometry;
					triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
					(Array.isArray(child.material) ? child.material : [child.material]).forEach(material => materials.add(material.uuid));
				});
				setStats({ triangles: Math.round(triangles), materials: materials.size, size: [size.x, size.y, size.z] });
				controlsRef.current = {
					reset,
					wireframe: isOn => object.traverse(child => {
						if (!(child instanceof THREE.Mesh)) return;
						(Array.isArray(child.material) ? child.material : [child.material]).forEach(material => {
							(material as import("three").MeshStandardMaterial).wireframe = isOn;
						});
					})
				}
				const resize = () => {
					const width = stage.clientWidth;
					const height = stage.clientHeight;
					renderer.setSize(width, height);
					camera.aspect = width / Math.max(1, height);
					camera.updateProjectionMatrix();
				}
				resize();
				const observer = new ResizeObserver(resize);
				observer.observe(stage);
				let frame = 0;
				const draw = () => {
					controls.update();
					renderer.render(scene, camera);
					frame = requestAnimationFrame(draw);
				}
				draw();
				cleanup = () => {
					cancelAnimationFrame(frame);
					observer.disconnect();
					controls.dispose();
					scene.traverse(child => {
						if (child instanceof THREE.Mesh) {
							child.geometry.dispose();
							(Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material.dispose());
						}
					});
					renderer.dispose();
					renderer.domElement.remove();
				}
			} catch (caught) {
				if (isActive) setError(caught instanceof ViewerTooBigError ? "too-big" : "failed");
			}
		})();
		return () => {
			isActive = false;
			cleanup?.();
			controlsRef.current = null;
		}
	}, [url, entry.sizeBytes, entry.name]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.model.failed")} />;
	const round = (value: number): string => (value >= 100 ? value.toFixed(0) : value >= 1 ? value.toFixed(1) : value.toPrecision(2));

	return (
		<>
			<ViewerTools>
				<ViewerTool
					icon={WireframeIcon}
					label={t("files.viewer.model.wireframe")}
					isPressed={isWireframe}
					onClick={() => {
						controlsRef.current?.wireframe(!isWireframe);
						setIsWireframe(current => !current);
					}}
				/>
				<ViewerTool
					icon={ResetViewIcon}
					label={t("files.viewer.model.reset")}
					onClick={() => controlsRef.current?.reset()}
				/>
			</ViewerTools>
			{stats && (
				<ViewerHint>
					{[
						t("files.viewer.model.triangles", { count: stats.triangles }),
						t("files.viewer.model.materials", { count: stats.materials }),
						stats.size.map(round).join(" × ")
					].join(" · ")}
				</ViewerHint>
			)}
			<div
				ref={stageRef}
				className={viewerStyles.model}
			>
				{!stats && <ViewerLoading />}
				{stats && <span className={viewerStyles.model__help}>{t("files.viewer.model.help")}</span>}
			</div>
		</>
	);
}

ModelViewer.displayName = "Viewer.Model";