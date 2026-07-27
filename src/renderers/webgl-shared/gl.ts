/** Raw WebGL2 helpers shared by the WebGL variants: context, program
 * compilation with surfaced errors, the fullscreen-triangle setup, and
 * texture upload (premultiplied RGBA for canvas-sourced textures). */

export interface GlContext {
	gl: WebGL2RenderingContext;
	program: WebGLProgram;
	dispose(): void;
}

export function createGlContext(
	canvas: HTMLCanvasElement,
	vertexSrc: string,
	fragmentSrc: string,
): GlContext {
	const gl = canvas.getContext("webgl2", {
		antialias: false,
		alpha: false,
		powerPreference: "high-performance",
	});
	if (!gl) throw new Error("webgl2 unavailable");

	const compile = (type: number, src: string) => {
		const shader = gl.createShader(type);
		if (!shader) throw new Error("createShader failed");
		gl.shaderSource(shader, src);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			const log = gl.getShaderInfoLog(shader);
			gl.deleteShader(shader);
			throw new Error(`shader compile error:\n${log}`);
		}
		return shader;
	};

	// createGlContext throws before returning a disposer, so every failure
	// path below must delete what it already allocated
	const vs = compile(gl.VERTEX_SHADER, vertexSrc);
	let fs: WebGLShader;
	try {
		fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
	} catch (err) {
		gl.deleteShader(vs);
		throw err;
	}
	const program = gl.createProgram();
	if (!program) {
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		throw new Error("createProgram failed");
	}
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		const log = gl.getProgramInfoLog(program);
		gl.deleteProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		throw new Error(`program link error:\n${log}`);
	}
	gl.useProgram(program);

	// One clipped triangle covers the viewport.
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

	return {
		gl,
		program,
		dispose() {
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.deleteShader(vs);
			gl.deleteShader(fs);
		},
	};
}

/** NPOT-safe texture: clamp + linear, no mipmaps. */
export function uploadTexture(
	gl: WebGL2RenderingContext,
	unit: number,
	source: TexImageSource,
	opts: { premultiply?: boolean } = {},
): WebGLTexture {
	const tex = gl.createTexture();
	if (!tex) throw new Error("createTexture failed");
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, opts.premultiply === true);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
	return tex;
}

/** 1D RGBA data texture (nearest filtering) for per-frame signal upload. */
export function createDataTexture(
	gl: WebGL2RenderingContext,
	unit: number,
	width: number,
): { tex: WebGLTexture; update(data: Uint8Array): void } {
	const tex = gl.createTexture();
	if (!tex) throw new Error("createTexture failed");
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA,
		width,
		1,
		0,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		null,
	);
	return {
		tex,
		update(data: Uint8Array) {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				0,
				0,
				width,
				1,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				data,
			);
		},
	};
}
