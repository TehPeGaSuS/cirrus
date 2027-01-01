// Encrypts the remembered SASL password with an AES-GCM key that is kept in
// IndexedDB and created non-extractable: page scripts can use it but never
// read it, and the password is not in localStorage as plain text. Anyone
// who can run code in this page or copy the whole browser profile can still
// decrypt it; this keeps it from casual view, it is not a vault.

const DB = "ptirc-webchat";
const STORE = "keys";
const KEY_ID = "remember";

function request(req) {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function openDB() {
	let req = indexedDB.open(DB, 1);
	req.onupgradeneeded = () => req.result.createObjectStore(STORE);
	return request(req);
}

async function getKey(create) {
	let db = await openDB();
	try {
		let key = await request(db.transaction(STORE).objectStore(STORE).get(KEY_ID));
		if (key || !create) {
			return key || null;
		}
		key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
		await request(db.transaction(STORE, "readwrite").objectStore(STORE).put(key, KEY_ID));
		return key;
	} finally {
		db.close();
	}
}

function toB64(buf) {
	return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function fromB64(s) {
	return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export async function encrypt(text) {
	let key = await getKey(true);
	let iv = crypto.getRandomValues(new Uint8Array(12));
	let data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
	return { iv: toB64(iv), data: toB64(data) };
}

// Resolves to null when the key is gone (site data cleared) or the value
// does not decrypt.
export async function decrypt(value) {
	try {
		let key = await getKey(false);
		if (!key || !value) {
			return null;
		}
		let data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(value.iv) }, key, fromB64(value.data));
		return new TextDecoder().decode(data);
	} catch {
		return null;
	}
}
