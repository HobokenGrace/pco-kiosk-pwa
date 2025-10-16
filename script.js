// ==UserScript==
// @name        Church Center Form Script
// @match       https://hobokengrace.churchcenter.com/people/forms/*
// @version     0.1
// @updateURL   https://raw.githubusercontent.com/HobokenGrace/pco-kiosk-pwa/refs/heads/main/script.js
// ==/UserScript==

const meta = document.querySelector('meta[name="apple-itunes-app"]');
if (meta) {
	meta.remove();
	alert('Smart App Banner meta tag removed.');
}

const header = document.querySelector('header.Header');
if (header) {
	header.remove();
	alert('Header removed.');
}
