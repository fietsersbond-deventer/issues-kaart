// @vitest-environment jsdom
//
// De kaart-eventbus delen tussen componenten. Echt zijn Vue (provide/inject) en mitt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import { vueGlobals } from "../helpers/vue";
import { useMapEventBus } from "../../app/composables/useMapEventBus";

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("kaart-eventbus delen tussen componenten", () => {
  /** Mount een parent die de eventbus aanbiedt en een child dat `childSetup` draait. */
  function mountWithEventBus(childSetup: () => void) {
    const Child = defineComponent({
      setup() {
        childSetup();
        return () => null;
      },
    });
    const Parent = defineComponent({
      setup() {
        const bus = useMapEventBus().provide();
        return () =>
          h("button", { onClick: () => bus.emit("startPoint") }, [h(Child)]);
      },
    });
    wrapper = mount(Parent);
  }

  it("een event van de parent bereikt een listener in een child component", async () => {
    const listener = vi.fn();
    mountWithEventBus(() =>
      useMapEventBus().inject()!.on("startPoint", listener),
    );

    await wrapper!.get("button").trigger("click");

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
