// @vitest-environment jsdom
//
// UserAvatar: de avatar van een online gebruiker. Vuetify is vervangen door eenvoudige stubs;
// een tooltip zet zijn tekst in `data-tooltip`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, mount, type VueWrapper } from "@vue/test-utils";
import { computed, defineComponent, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import UserAvatar from "../../../app/components/user/UserAvatar.vue";

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});

const stubs = {
  ...uiStubs,
  VTooltip: Tooltip,
  VAvatar: Slot,
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("online gebruikers", () => {
  // Mock-store met zeven gebruikers die een dag geleden verbonden. De
  // initialen zijn altijd "PP"; de naam is "Person <nummer>".
  const users = ref(
    Array.from({ length: 7 }, (_, i) => ({
      peerId: String(i),
      userId: i,
      username: `user${i}`,
      name: `Person ${i}`,
      connectedAt: 0,
    })),
  );

  beforeEach(() => {
    users.value = users.value.map((user) => ({
      ...user,
      connectedAt: Date.now() - DAY,
    }));
    vi.stubGlobal("useOnlineUsers", () => ({
      displayedOnlineUsers: users,
      displayedUserCount: computed(() => users.value.length),
      getUserDisplayName: (user: { name: string }) => user.name,
      getUserInitials: () => "PP",
      getUserAvatarColor: () => "#424242",
    }));
  });

  describe("avatar", () => {
    function mountAvatar(props: Record<string, unknown> = {}) {
      wrapper = mount(UserAvatar, {
        props: { user: users.value[0]!, ...props },
        global: { stubs },
      });
    }

    function tooltip() {
      return wrapper.findComponent(Tooltip).props("text");
    }

    it("toont de initialen", () => {
      mountAvatar();

      expect(wrapper.text()).toBe("PP");
    });

    // De tooltip noemt hoe lang de gebruiker al online is, in de grootste eenheid.
    it.each([
      { online: DAY, label: "1d geleden" },
      { online: HOUR, label: "1u geleden" },
      { online: MINUTE, label: "1m geleden" },
      { online: 0, label: "zojuist" },
    ])("zegt '$label' na $online ms online", ({ online, label }) => {
      mountAvatar({
        user: { ...users.value[0]!, connectedAt: Date.now() - online },
      });

      expect(tooltip()).toContain(label);
    });

    it("toont geen tooltip als dat is uitgezet", () => {
      mountAvatar({ showTooltip: false });

      expect(tooltip()).toBe("");
    });

    it("schaalt de tekst mee met een grootte die als tekst is opgegeven", () => {
      mountAvatar({ size: "40" });

      // 40% van de grootte, maar minstens 8px
      expect(wrapper.get(".avatar-text").attributes("style")).toContain(
        "font-size: 16px",
      );
    });
  });
});
