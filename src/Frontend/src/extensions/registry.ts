import { shallowReactive } from "vue";
import type { Extension } from "./types";

export const extensions = shallowReactive<Extension[]>([]);

export const extensionPath = (id: string) => `/ext/${id}`;
