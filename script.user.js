// ==UserScript==
// @name        Church Center Form Script
// @match       https://hobokengrace.churchcenter.com/*
// @version     0.1.3
// @updateURL   https://raw.githubusercontent.com/HobokenGrace/pco-kiosk-pwa/refs/heads/main/script.user.js
// ==/UserScript==

// alert the current url to check whether the script is running on the intended page
alert(`Current URL: ${window.location.href}`);

const meta = document.querySelector('meta[name="apple-itunes-app"]');
if (meta) {
  meta.remove();
  alert("Smart App Banner meta tag removed.");
}

const header = document.querySelector("header.Header");
if (header) {
  header.remove();
  alert("Header removed.");
}
