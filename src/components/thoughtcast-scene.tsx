"use client";

import { useEffect, useRef, useState } from "react";

const IMAGE_URL = "/thoughtcast-scene.jpg";
const IMAGE_ALT =
	"A fountain pen fused with a wireframe radio antenna hovers over an impossible Escher-like stone labyrinth, casting a glowing teal waveform across the dark floor.";

const VERTEX_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
	vUv = aPos * 0.5 + 0.5;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SRC = `
precision highp float;

uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uImg;
uniform float uTime;
uniform vec2 uMouse;

varying vec2 vUv;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
	// Cover-fit the image onto the canvas (crop, never letterbox)
	float canvasAspect = uRes.x / uRes.y;
	float imageAspect = uImg.x / uImg.y;
	vec2 uv = vUv - 0.5;
	if (canvasAspect > imageAspect) {
		uv.y *= imageAspect / canvasAspect;
	} else {
		uv.x *= canvasAspect / imageAspect;
	}

	// Slight zoom-in leaves margin for parallax + idle drift
	float t = uTime;
	vec2 drift = vec2(sin(t * 0.11), cos(t * 0.09)) * 0.004;
	uv = uv / 1.06 + uMouse * 0.012 + drift + 0.5;

	vec3 col = texture2D(uTex, uv).rgb;
	float luma = dot(col, vec3(0.299, 0.587, 0.114));

	// Mask of the teal signal glow (waveform, ripple rings, spectrum chart)
	float signal = clamp((min(col.g, col.b) - col.r) * 4.0, 0.0, 1.0);
	vec3 teal = vec3(0.45, 0.95, 0.9);

	// Breathing intensity on the glow itself
	float pulse = 0.5 + 0.5 * sin(t * 1.4);
	col += teal * signal * pulse * 0.35;

	// Playhead sweep across the waveform
	float sweepX = fract(t * 0.05) * 1.4 - 0.2;
	float band = exp(-pow((uv.x - sweepX) * 30.0, 2.0));
	col += teal * signal * band * 0.9;

	// Ripple rings expanding across the dark floor from the signal center
	float darkFloor = smoothstep(0.30, 0.08, luma);
	vec2 d = (uv - vec2(0.625, 0.28)) * vec2(imageAspect, 1.0);
	float r = length(d);
	float phase = fract(t * 0.12);
	float ring = exp(-pow((r - phase * 0.5) * 45.0, 2.0)) * (1.0 - phase);
	col += teal * ring * darkFloor * 0.22;

	// Vignette
	vec2 vc = vUv - 0.5;
	col *= 1.0 - dot(vc, vc) * 0.55;

	// Film grain
	col += (hash(gl_FragCoord.xy + fract(t) * 100.0) - 0.5) * 0.035;

	gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error("Shader compile error:", gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

export default function ThoughtcastScene() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [failed, setFailed] = useState(false);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		const gl = canvas.getContext("webgl", {
			antialias: false,
			alpha: false,
			powerPreference: "high-performance",
		});
		if (!gl) {
			setFailed(true);
			return;
		}

		const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
		const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
		const program = gl.createProgram();
		if (!vertexShader || !fragmentShader || !program) {
			setFailed(true);
			return;
		}
		gl.attachShader(program, vertexShader);
		gl.attachShader(program, fragmentShader);
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error("Program link error:", gl.getProgramInfoLog(program));
			setFailed(true);
			return;
		}
		gl.useProgram(program);

		// One clipped triangle covers the whole viewport
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array([-1, -1, 3, -1, -1, 3]),
			gl.STATIC_DRAW,
		);
		const aPos = gl.getAttribLocation(program, "aPos");
		gl.enableVertexAttribArray(aPos);
		gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

		const uTex = gl.getUniformLocation(program, "uTex");
		const uRes = gl.getUniformLocation(program, "uRes");
		const uImg = gl.getUniformLocation(program, "uImg");
		const uTime = gl.getUniformLocation(program, "uTime");
		const uMouse = gl.getUniformLocation(program, "uMouse");

		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		// NPOT texture: clamp + linear, no mipmaps
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.uniform1i(uTex, 0);

		const reduceMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;

		let disposed = false;
		let loaded = false;
		let raf = 0;
		const mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
		const start = performance.now();

		const draw = () => {
			const t = reduceMotion ? 0 : (performance.now() - start) / 1000;
			mouse.x += (mouse.targetX - mouse.x) * 0.06;
			mouse.y += (mouse.targetY - mouse.y) * 0.06;
			gl.uniform1f(uTime, t);
			gl.uniform2f(uMouse, mouse.x, mouse.y);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const loop = () => {
			if (disposed) return;
			draw();
			raf = requestAnimationFrame(loop);
		};

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			canvas.width = Math.round(canvas.clientWidth * dpr);
			canvas.height = Math.round(canvas.clientHeight * dpr);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.uniform2f(uRes, canvas.width, canvas.height);
			if (loaded && reduceMotion) draw();
		};
		resize();
		window.addEventListener("resize", resize);

		const onPointerMove = (e: PointerEvent) => {
			mouse.targetX = (e.clientX / window.innerWidth) * 2 - 1;
			mouse.targetY = 1 - (e.clientY / window.innerHeight) * 2;
		};
		if (!reduceMotion) window.addEventListener("pointermove", onPointerMove);

		const image = new Image();
		image.src = IMAGE_URL;
		image.onload = () => {
			if (disposed) return;
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGB,
				gl.RGB,
				gl.UNSIGNED_BYTE,
				image,
			);
			gl.uniform2f(uImg, image.naturalWidth, image.naturalHeight);
			loaded = true;
			setReady(true);
			if (reduceMotion) {
				draw();
			} else {
				raf = requestAnimationFrame(loop);
			}
		};
		image.onerror = () => {
			if (!disposed) setFailed(true);
		};

		return () => {
			disposed = true;
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", resize);
			window.removeEventListener("pointermove", onPointerMove);
			gl.deleteTexture(texture);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.deleteShader(vertexShader);
			gl.deleteShader(fragmentShader);
		};
	}, []);

	if (failed) {
		return (
			<main className="fixed inset-0">
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src={IMAGE_URL}
					alt={IMAGE_ALT}
					className="h-full w-full object-cover"
				/>
			</main>
		);
	}

	return (
		<main className="fixed inset-0">
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={IMAGE_ALT}
				className={`h-full w-full transition-opacity duration-1000 ${
					ready ? "opacity-100" : "opacity-0"
				}`}
			/>
		</main>
	);
}
