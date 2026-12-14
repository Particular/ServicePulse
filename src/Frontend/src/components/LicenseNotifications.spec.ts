import { render, screen, within } from "@component-test-utils";
import { fireEvent } from "@testing-library/vue";
import { createTestingPinia } from "@pinia/testing";
import { defineComponent, h, nextTick } from "vue";
import { describe, expect, test, vi } from "vitest";
import LicenseNotifications from "@/components/LicenseNotifications.vue";
import ToastContainer from "@/components/toast/ToastContainer.vue";
import { LicenseStatus, upgradeProtectionUnsupportedMessage } from "@/resources/LicenseInfo";
import routeLinks from "@/router/routeLinks";
import { useConfigurationStore } from "@/stores/ConfigurationStore";
import { useLicenseStore } from "@/stores/LicenseStore";

const resolve = vi.hoisted(() => vi.fn(() => ({ href: "#/configuration" })));

vi.mock("vue-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-router")>()),
  useRouter: () => ({ resolve }),
}));

const extensionUrl = 'https://particular.net/extend-your-trial?p=servicepulse&value="quoted"';

describe("LicenseNotifications", () => {
  test.each([
    {
      status: LicenseStatus.ValidWithExpiringTrial,
      isMassTransitConnector: false,
      heading: "Non-production development license expiring",
      body: "Your non-production development license will expire soon. To continue using the Particular Service Platform you'll need to extend your license.",
    },
    {
      status: LicenseStatus.ValidWithExpiringTrial,
      isMassTransitConnector: true,
      heading: "Early Access license expiring",
      body: "Your Early Access license will expire soon. To continue using the Particular Service Platform you'll need to extend your license.",
    },
    {
      status: LicenseStatus.ValidWithExpiringSubscription,
      isMassTransitConnector: false,
      heading: "Platform license expires soon",
      body: "Once the license expires you'll no longer be able to continue using the Particular Service Platform.",
    },
  ])("renders a persistent warning for $heading", async ({ status, isMassTransitConnector, heading, body }) => {
    const { licenseStore } = renderNotifications(isMassTransitConnector);
    licenseStore.license.license_status = status;
    await nextTick();

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByText("Warning:")).toBeInTheDocument();
    expect(within(alert).getByText(heading)).toBeInTheDocument();
    expect(within(alert).getByText(body)).toBeInTheDocument();
    expect(within(alert).getByRole("button", { name: "Close notification" })).toBeInTheDocument();
    expect(resolve).toHaveBeenCalledWith(routeLinks.configuration.root);
    const details = within(alert).getByRole("link", { name: "View license details" });
    expect(details).toHaveAttribute("href", "#/configuration");
    if (status === LicenseStatus.ValidWithExpiringTrial) {
      const extension = within(alert).getByRole("link", { name: "Extend your license" });
      expect(extension).toHaveAttribute("href", extensionUrl);
      expect(extension).toHaveClass("toast-action-primary");
      expect(details).not.toHaveClass("toast-action-primary");
      expect(within(alert).getAllByRole("link")).toEqual([extension, details]);
    } else {
      expect(details).toHaveClass("toast-action-primary");
      expect(within(alert).getAllByRole("link")).toEqual([details]);
    }
  });

  test.each([
    { status: LicenseStatus.InvalidDueToExpiredTrial, message: "Your license has expired. Please contact Particular Software support at:" },
    { status: LicenseStatus.InvalidDueToExpiredSubscription, message: "Your license has expired. Please contact Particular Software support at:" },
    { status: LicenseStatus.InvalidDueToUpgradeProtectionNoLongerBeingSupported, message: `${upgradeProtectionUnsupportedMessage} Please contact Particular Software support at:` },
  ])("renders a persistent error for $status", async ({ status, message }) => {
    const { licenseStore } = renderNotifications();
    licenseStore.license.license_status = status;
    await nextTick();

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByText("Error:")).toBeInTheDocument();
    expect(within(alert).getByText(message)).toBeInTheDocument();
    const support = within(alert).getByRole("link", { name: "https://particular.net/support" });
    expect(support).toHaveAttribute("href", "https://particular.net/support");
    expect(support).not.toHaveClass("btn");
    expect(within(alert).getAllByRole("link")).toEqual([support]);
  });

  test("does not notify for valid or unavailable licenses", async () => {
    const { licenseStore } = renderNotifications();
    licenseStore.license.license_status = LicenseStatus.Valid;
    await nextTick();
    licenseStore.license.license_status = LicenseStatus.Unavailable;
    await nextTick();

    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("shows one notification that follows the license status", async () => {
    const { licenseStore } = renderNotifications(true);
    licenseStore.license.license_status = LicenseStatus.ValidWithExpiringTrial;
    expect(await screen.findByText("Early Access license expiring")).toBeInTheDocument();

    licenseStore.license.license_status = LicenseStatus.InvalidDueToExpiredTrial;
    await nextTick();

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(within(alerts[0]!).getByText("Error:")).toBeInTheDocument();
    expect(within(alerts[0]!).getByText("Your license has expired. Please contact Particular Software support at:")).toBeInTheDocument();

    licenseStore.license.license_status = LicenseStatus.Valid;
    await nextTick();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("keeps the notification's content valid while it closes because the license became valid", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { licenseStore } = renderNotifications();
    licenseStore.license.license_status = LicenseStatus.InvalidDueToExpiredTrial;
    await screen.findByRole("alert");

    licenseStore.license.license_status = LicenseStatus.Valid;
    await nextTick();

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test("stays closed after the user closes it until the license status changes", async () => {
    const { licenseStore } = renderNotifications();
    licenseStore.license.license_status = LicenseStatus.ValidWithExpiringSubscription;
    const alert = await screen.findByRole("alert");

    await fireEvent.click(within(alert).getByRole("button", { name: "Close notification" }));
    licenseStore.license.license_extension_url = "https://example.com/new-extension";
    await nextTick();
    expect(screen.queryByRole("alert")).toBeNull();

    licenseStore.license.license_status = LicenseStatus.ValidWithExpiringTrial;
    const reopened = await screen.findByRole("alert");
    expect(within(reopened).getByRole("link", { name: "Extend your license" })).toHaveAttribute("href", "https://example.com/new-extension");
  });
});

function renderNotifications(isMassTransitConnector = false) {
  const pinia = createTestingPinia({
    createSpy: vi.fn,
    stubActions: (_action, store) => store.$id !== "ToastStore",
    initialState: {
      ConfigurationStore: { configuration: isMassTransitConnector ? { mass_transit_connector: {} } : null },
    },
  });
  const licenseStore = useLicenseStore(pinia);
  const configurationStore = useConfigurationStore(pinia);
  licenseStore.license.license_extension_url = extensionUrl;
  const Host = defineComponent(() => () => [h(ToastContainer), h(LicenseNotifications)]);
  render(Host, { global: { plugins: [pinia] } });
  expect(licenseStore.refresh).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
  return { licenseStore, configurationStore };
}
