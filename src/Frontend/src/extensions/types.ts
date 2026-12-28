import type { Component } from "vue";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

export const EXTENSION_API_VERSION = 1;

export interface Extension {
  apiVersion: number;
  id: string;
  title: string;
  icon: IconDefinition;
  component: Component;
}
