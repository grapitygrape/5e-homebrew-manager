// Fills the data folder's fonts/ with the custom fonts it's missing: Sovereignty from the
// MEGA links in the defaults gist, Modesto Condensed from any Foundry install, which serves
// it publicly. A font already there is never replaced, so only the first run downloads.
//   node fetch-fonts.mjs <defaults gist URL>
// Reads HBM_DATA_DIR (the data folder) and HBM_FOUNDRY_URLS (comma-separated).
// Exit 0: every font is in place. Exit 2: some couldn't be fetched (offline, link gone);
// the site and app fall back to the next font, so that isn't fatal.
import crypto from "node:crypto";
import {existsSync, promises as fs} from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";

/** The files the app, the reskin and the site theme read from fonts/. */
export const MEGA_FONTS = ["sovereignty-bold.woff2", "sovereignty-black.woff2"];
export const FOUNDRY_FONTS = ["modesto-condensed.woff2", "modesto-condensed-bold.woff2"];

const TIMEOUT_MS = 30_000;

const base64url = s => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** A MEGA file link's id and AES key/IV. The 256-bit key folds into 128 bits. */
export const parseMegaLink = link => {
	const m = /^https:\/\/mega\.nz\/file\/([\w-]+)#([\w-]+)$/.exec(String(link).trim());
	if (!m) return null;
	const raw = base64url(m[2]);
	if (raw.length !== 32) return null;
	const key = Buffer.alloc(16);
	for (let i = 0; i < 4; i++) key.writeUInt32BE((raw.readUInt32BE(i * 4) ^ raw.readUInt32BE((i + 4) * 4)) >>> 0, i * 4);
	const iv = Buffer.alloc(16);
	raw.copy(iv, 0, 16, 24);
	return {id: m[1], key, iv};
};

/** The file name from MEGA's encrypted attributes (`MEGA{"n":...}`), or null. */
export const megaFileName = (at, key) => {
	try {
		const d = crypto.createDecipheriv("aes-128-cbc", key, Buffer.alloc(16));
		d.setAutoPadding(false);
		const text = Buffer.concat([d.update(base64url(at)), d.final()]).toString("utf8").replace(/\0+$/, "");
		if (!text.startsWith("MEGA{")) return null;
		const name = JSON.parse(text.slice(4)).n;
		return typeof name === "string" ? name : null;
	} catch {
		return null;
	}
};

export const decryptMega = (bytes, {key, iv}) => {
	const d = crypto.createDecipheriv("aes-128-ctr", key, iv);
	return Buffer.concat([d.update(bytes), d.final()]);
};

/** A whole WOFF2 file: its signature, and the length its header records. */
export const isWoff2 = buf => buf.length > 12 && buf.toString("latin1", 0, 4) === "wOF2" && buf.readUInt32BE(8) === buf.length;

const get = async (url, init) => {
	const res = await fetch(url, {...init, signal: AbortSignal.timeout(TIMEOUT_MS)});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res;
};

/** Download and decrypt one MEGA link: its file name and bytes. */
export const fetchMega = async (link, fetchImpl = get) => {
	const parsed = parseMegaLink(link);
	if (!parsed) throw new Error("not a mega.nz/file link with its key");
	const res = await fetchImpl("https://g.api.mega.co.nz/cs", {method: "POST", body: JSON.stringify([{a: "g", g: 1, p: parsed.id}])});
	const [info] = await res.json();
	// MEGA answers a bad request with a negative number instead of an object.
	if (typeof info !== "object" || !info?.g) throw new Error(`MEGA error ${info}`);
	const name = megaFileName(info.at, parsed.key);
	const bytes = decryptMega(Buffer.from(await (await fetchImpl(info.g)).arrayBuffer()), parsed);
	return {name, bytes};
};

// Write beside the target and rename, so a failed write never leaves half a font.
const writeFont = async (fontsDir, name, bytes) => {
	await fs.mkdir(fontsDir, {recursive: true});
	const tmp = path.join(fontsDir, `.${name}.part`);
	await fs.writeFile(tmp, bytes);
	await fs.rename(tmp, path.join(fontsDir, name));
};

/**
 * Fetch the missing fonts into `fontsDir`. Returns one line per font and whether all are in
 * place. MEGA files are named by their decrypted file name, not the gist's keys.
 */
export const fetchFonts = async ({fontsDir, gistUrl, foundryUrls, fetchImpl = get}) => {
	const lines = [];
	const missing = names => names.filter(n => !existsSync(path.join(fontsDir, n)));
	for (const name of [...MEGA_FONTS, ...FOUNDRY_FONTS]) {
		if (!missing([name]).length) lines.push(`${name}: already in the data folder`);
	}

	if (missing(MEGA_FONTS).length) {
		let links = [];
		try {
			const gist = await (await fetchImpl(gistUrl, {cache: "no-store"})).json();
			links = Object.values(gist?.fonts ?? {}).filter(v => typeof v === "string");
		} catch (e) {
			lines.push(`Couldn't read the font links from the defaults gist: ${e.message}`);
		}
		for (const link of links) {
			try {
				const {name, bytes} = await fetchMega(link, fetchImpl);
				if (!MEGA_FONTS.includes(name)) lines.push(`Skipped a MEGA file named ${JSON.stringify(name)}: not one of ${MEGA_FONTS.join(", ")}`);
				else if (!missing([name]).length) continue;
				else if (!isWoff2(bytes)) lines.push(`${name}: the download isn't a whole WOFF2 file`);
				else {
					await writeFont(fontsDir, name, bytes);
					lines.push(`${name}: downloaded from MEGA`);
				}
			} catch (e) {
				lines.push(`Couldn't download ${link.split("#")[0]}: ${e.message}`);
			}
		}
	}

	for (const name of missing(FOUNDRY_FONTS)) {
		const tried = [];
		for (const url of foundryUrls) {
			const src = `${url.replace(/\/+$/, "")}/fonts/modesto-condensed/${name}`;
			try {
				const bytes = Buffer.from(await (await fetchImpl(src)).arrayBuffer());
				if (!isWoff2(bytes)) throw new Error("not a whole WOFF2 file");
				await writeFont(fontsDir, name, bytes);
				lines.push(`${name}: copied from Foundry at ${url}`);
				break;
			} catch (e) {
				tried.push(`${url} (${e.message})`);
			}
		}
		if (missing([name]).length) {
			lines.push(foundryUrls.length ? `${name}: no Foundry install answered: ${tried.join(", ")}` : `${name}: no Foundry URL is set in Settings`);
		}
	}

	const stillMissing = missing([...MEGA_FONTS, ...FOUNDRY_FONTS]);
	if (stillMissing.length) lines.push(`Still missing: ${stillMissing.join(", ")}. Pages use the next font in their stack.`);
	return {lines, complete: !stillMissing.length};
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const dataDir = process.env.HBM_DATA_DIR?.trim();
	const [gistUrl] = process.argv.slice(2);
	if (!dataDir || !gistUrl) {
		console.error("Usage: HBM_DATA_DIR=<data folder> node fetch-fonts.mjs <defaults gist URL>");
		process.exit(1);
	}
	const foundryUrls = (process.env.HBM_FOUNDRY_URLS ?? "").split(",").map(s => s.trim()).filter(Boolean);
	const {lines, complete} = await fetchFonts({fontsDir: path.join(dataDir, "fonts"), gistUrl, foundryUrls});
	for (const line of lines) console.log(line);
	process.exit(complete ? 0 : 2);
}
