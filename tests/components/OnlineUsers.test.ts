// @vitest-environment jsdom
//
// OnlineUsers: de lijst met online gebruikers. Vuetify is vervangen door eenvoudige stubs;
// een tooltip zet zijn tekst in `data-tooltip`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { computed, defineComponent, ref } from "vue";
import { vueGlobals } from "../helpers/vue";
import { Slot, uiStubs } from "../helpers/ui";
import OnlineUsers from "../../app/components/OnlineUsers.vue";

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
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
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

  describe("lijst", () => {
    function mountList(props: Record<string, unknown> = {}) {
      wrapper = mount(OnlineUsers, {
        props,
        global: { stubs: { ...stubs, UserAvatar: true } },
      });
    }

    function overflowTooltip() {
      return wrapper.findComponent(Tooltip).props("text");
    }

    // Standaard hoogstens 5 plekken: 4 avatars en een teller voor de rest.
    it("telt de gebruikers die niet passen", () => {
      mountList();

      expect(wrapper.text()).toContain("+3");
    });

    it("noemt de verborgen gebruikers in de tooltip", () => {
      mountList();

      expect(overflowTooltip()).toBe("Person 4, Person 5, Person 6");
    });

    it("noemt na drie verborgen gebruikers alleen het aantal anderen", () => {
      mountList({ maxAvatars: 2 });

      expect(overflowTooltip()).toBe(
        "Person 1, Person 2, Person 3 en 3 anderen",
      );
    });

    it("toont een avatar per gebruiker als ze allemaal passen", async () => {
      mountList();

      users.value = users.value.slice(0, 1);
      await flushPromises();

      expect(wrapper.findAllComponents({ name: "UserAvatar" })).toHaveLength(1);
    });

    // Een class van de parent, zoals een marge, laat zonder gebruikers geen gat.
    it.each([
      { online: 1, rendered: true },
      { online: 0, rendered: false },
    ])(
      "rendert met $online gebruikers online het blok met marge: $rendered",
      ({ online, rendered }) => {
        const everyone = users.value;
        users.value = everyone.slice(0, online);
        try {
          wrapper = mount(OnlineUsers, {
            attrs: { class: "mr-4" },
            global: { stubs: { ...stubs, UserAvatar: true } },
          });

          expect(wrapper.find(".mr-4").exists()).toBe(rendered);
        } finally {
          users.value = everyone;
        }
      },
    );
  });
});
