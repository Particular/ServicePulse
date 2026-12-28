import { faPuzzlePiece } from "@fortawesome/free-solid-svg-icons";
import { defineExtension } from "servicepulse-extension-sdk";
import SampleView from "./SampleView.vue";

export default defineExtension({
  id: "sample",
  title: "Sample extension",
  icon: faPuzzlePiece,
  component: SampleView,
});
