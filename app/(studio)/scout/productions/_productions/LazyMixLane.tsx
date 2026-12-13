"use client";

// THE MIX LANE, LOADED WHEN A PRODUCTION'S CUT PANEL SHOWS IT. The lane (rows, bus, Web Audio preview) is about 11 KB
// gzipped on /scout/productions' first load (measured 2026-12-13, spark audio-control), and it only renders once a
// production has its audio decision: this keeps that weight off the graph and every earlier stage.
import dynamic from "next/dynamic";

export const MixLane = dynamic(() => import("./MixLane.tsx").then((m) => m.MixLane));
