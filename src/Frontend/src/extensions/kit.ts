// Public API for extensions. A breaking change here requires a new EXTENSION_API_VERSION. See docs/frontend/extensions.md.
import ActionButton from "@/components/ActionButton.vue";
import ColumnHeader from "@/components/ColumnHeader.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import DataView from "@/components/DataView.vue";
import FAIcon from "@/components/FAIcon.vue";
import FilterInput from "@/components/FilterInput.vue";
import LoadingSpinner from "@/components/LoadingSpinner.vue";
import ModalDialog from "@/components/ModalDialog.vue";
import NoData from "@/components/NoData.vue";
import PaginationStrip from "@/components/PaginationStrip.vue";
import TextInput from "@/components/TextInput.vue";
import { toast } from "@/composables/toast";
import serviceControlClient from "@/components/serviceControlClient";
import { useBackend } from "./backend";

export const fetchFromServiceControl = (suffix: string) => serviceControlClient.fetchFromServiceControl(suffix);

export { ActionButton, ColumnHeader, ConfirmDialog, DataView, FAIcon, FilterInput, LoadingSpinner, ModalDialog, NoData, PaginationStrip, TextInput, toast, useBackend };
