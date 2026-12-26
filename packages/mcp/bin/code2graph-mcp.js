#!/usr/bin/env node
import { ensureBuild, SERVER_FILE } from "../scripts/build.mjs";
import { pathToFileURL } from "node:url";

await ensureBuild();
await import(pathToFileURL(SERVER_FILE).href);
