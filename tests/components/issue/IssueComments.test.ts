// @vitest-environment jsdom
//
// IssueComments: opmerkingen bij een onderwerp. Echt: de component,
// handleLocalLinks, formatDbTimestamp en useStreetViewEmbeds. Mocks: Vuetify en
// de snackbar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import IssueComments from "../../../app/components/issue/IssueComments.vue";
import { handleLocalLinks } from "../../../app/utils/handleLocalLinks";
import { formatDbTimestamp } from "../../../app/utils/formatDbTimestamp";
import { useStreetViewEmbeds } from "../../../app/composables/useStreetViewEmbeds";
import type { Comment } from "../../../shared/types/Comment";

const stubs = {
  ...uiStubs,
  VAvatar: Slot,
};

const showError = vi.fn();
const showSuccess = vi.fn();
const showPersistent = vi.fn();
const loggedIn = ref(true);
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  showError.mockClear();
  showSuccess.mockClear();
  showPersistent.mockClear();
  vueGlobals();
  loggedIn.value = true;
  vi.stubGlobal("handleLocalLinks", handleLocalLinks);
  vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
  vi.stubGlobal("useIssues", () => ({ issues: [] }));
  vi.stubGlobal("useUserSession", () => ({ loggedIn }));
  vi.stubGlobal("useSnackbar", () => ({
    showError,
    showSuccess,
    showPersistent,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("IssueComments", () => {
  // Mocks: de opmerkingen-API (list/create/update/remove), de ingelogde
  // gebruiker, de realtime-verbinding (de test stuurt zelf berichten met
  // sendRealtime) en confirm(). IssueCommentEditor is een invoerveld met de
  // knoppen submit en cancel.
  const ISSUE_ID = 10;
  const alice = { id: 1, name: "Alice", role: "user" };
  const admin = { id: 1, name: "Admin", role: "admin" };

  function comment(fields: Partial<Comment> & { id: number }): Comment {
    return {
      issue_id: ISSUE_ID,
      author_id: 1,
      author_name: "Alice",
      body: `<p>Comment ${fields.id}</p>`,
      created_at: "2026-01-01T10:00:00Z",
      updated_at: null,
      deleted_at: null,
      is_deleted: false,
      ...fields,
    };
  }

  const commentsApi = {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const confirmDelete = vi.fn();
  let realtimeSubscriber: ((message: unknown) => void) | null;

  const CommentEditorStub = defineComponent({
    name: "IssueCommentEditor",
    props: ["modelValue", "submitText", "loading"],
    emits: ["submit", "cancel", "update:modelValue"],
    template:
      '<div class="comment-editor-stub"><input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><button class="submit-btn" @click="$emit(\'submit\', modelValue)">{{ submitText }}</button><button class="cancel-btn" @click="$emit(\'cancel\')">Cancel</button></div>',
  });

  beforeEach(() => {
    Object.values(commentsApi).forEach((mock) => mock.mockReset());
    commentsApi.list.mockResolvedValue([]);
    confirmDelete.mockReset().mockReturnValue(true);
    realtimeSubscriber = null;
    vi.stubGlobal("useCommentsApi", () => commentsApi);
    vi.stubGlobal("useConnectionStatus", () => ({ isConnected: ref(true) }));
    vi.stubGlobal("useStreetViewEmbeds", useStreetViewEmbeds);
    vi.stubGlobal("confirm", confirmDelete);
    vi.stubGlobal("useRealtime", () => ({
      subscribe: (callback: (message: unknown) => void) => {
        realtimeSubscriber = callback;
        return () => {
          realtimeSubscriber = null;
        };
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  async function mountComments(
    comments: Comment[],
    user: typeof alice = alice,
  ) {
    commentsApi.list.mockResolvedValueOnce(comments);
    vi.stubGlobal("useUserSession", () => ({
      loggedIn: ref(true),
      user: ref(user),
    }));
    wrapper = mount(IssueComments, {
      props: { issueId: ISSUE_ID },
      global: {
        stubs: {
          ...stubs,
          ImageViewer: Slot,
          IssueCommentEditor: CommentEditorStub,
        },
      },
    });
    await flushPromises();
  }

  async function sendRealtime(type: string, payload: object) {
    realtimeSubscriber!({ type, payload });
    await flushPromises();
  }

  /** Typt in een editor en verstuurt. */
  async function submitEditor(editor: VueWrapper, body: string) {
    editor.vm.$emit("update:modelValue", body);
    editor.vm.$emit("submit", body);
    await flushPromises();
  }

  /** De editor voor een nieuwe opmerking, onderaan. */
  function newCommentEditor() {
    return wrapper.findAllComponents(CommentEditorStub).at(-1)! as VueWrapper;
  }

  function cardText(index: number) {
    return wrapper.findAll(".comment-card")[index]!.text();
  }

  const EDIT = 'button[aria-label="Opmerking bewerken"]';
  const DELETE = 'button[aria-label="Opmerking verwijderen"]';

  describe("tonen", () => {
    it("laadt de opmerkingen van het onderwerp", async () => {
      await mountComments([]);

      expect(commentsApi.list).toHaveBeenCalledWith(ISSUE_ID);
    });

    it("meldt pas na het laden dat er geen opmerkingen zijn", async () => {
      const mounted = mountComments([]);
      expect(wrapper.text()).not.toContain("nog geen opmerkingen");

      await mounted;
      expect(wrapper.text()).toContain("nog geen opmerkingen");
    });

    it("toont de auteur", async () => {
      await mountComments([comment({ id: 1, author_name: "Alice" })]);

      expect(cardText(0)).toContain("Alice");
    });

    it.each([
      { season: "winter", created_at: "2026-01-15 10:00:00", shown: "11:00" },
      { season: "zomer", created_at: "2026-07-15 10:00:00", shown: "12:00" },
    ])(
      "toont een UTC-tijd uit de database in de $season als $shown",
      async ({ created_at, shown }) => {
        await mountComments([comment({ id: 1, created_at })]);

        expect(cardText(0)).toContain(shown);
      },
    );

    it("toont de tekst", async () => {
      await mountComments([comment({ id: 1, body: "<p>First comment</p>" })]);

      expect(cardText(0)).toContain("First comment");
    });

    it("toont van een verwijderde opmerking alleen de vervangende tekst", async () => {
      await mountComments([
        comment({ id: 2, body: "[deleted comment]", is_deleted: true }),
      ]);

      expect(cardText(0)).toContain("[deleted comment]");
    });

    // Twee woorden: eerste letters; één woord: eerste twee letters; geen naam: ?.
    it.each([
      { name: "Jan de Vries", initials: "JV" },
      { name: "SingleName", initials: "SI" },
      { name: null, initials: "?" },
    ])("toont voor auteur $name de initialen $initials", async (author) => {
      await mountComments([comment({ id: 1, author_name: author.name })]);

      expect(cardText(0)).toContain(author.initials);
    });

    it("toont geen beheerknoppen bij de opmerking van een ander", async () => {
      await mountComments([comment({ id: 1, author_id: 2 })]);

      expect(exists(EDIT)).toBe(false);
    });

    it("laat een beheerder de opmerking van een ander beheren", async () => {
      await mountComments([comment({ id: 1, author_id: 2 })], admin);

      expect(exists(EDIT)).toBe(true);
    });

    it("meldt als de opmerkingen niet geladen kunnen worden", async () => {
      commentsApi.list.mockRejectedValueOnce(new Error("Network error"));

      await mountComments([]);

      expect(wrapper.text()).toContain("Kon opmerkingen niet laden.");
    });

    it("laadt de opmerkingen van een ander onderwerp als dat getoond wordt", async () => {
      await mountComments([]);
      commentsApi.list.mockResolvedValueOnce([
        comment({ id: 5, issue_id: 11, body: "<p>Other issue</p>" }),
      ]);

      await wrapper.setProps({ issueId: 11 });
      await flushPromises();

      expect(cardText(0)).toContain("Other issue");
    });
  });

  describe("plaatsen", () => {
    const created = comment({ id: 3, body: "<p>Brand new</p>" });

    // Er staat al een opmerking; de nieuwe komt eronder.
    beforeEach(() => mountComments([comment({ id: 1 })]));

    it("stuurt de nieuwe opmerking naar de server", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(commentsApi.create).toHaveBeenCalledWith(
        ISSUE_ID,
        "<p>Brand new</p>",
      );
    });

    it("toont de nieuwe opmerking", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(cardText(1)).toContain("Brand new");
    });

    it("meldt dat de opmerking geplaatst is", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(showSuccess).toHaveBeenCalledWith("Opmerking geplaatst");
    });

    it("meldt als plaatsen mislukt", async () => {
      commentsApi.create.mockRejectedValueOnce(new Error("Create failed"));

      await submitEditor(newCommentEditor(), "<p>Failing comment</p>");

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet plaatsen");
    });
  });

  describe("bewerken", () => {
    const updated = comment({
      id: 1,
      body: "<p>Updated text</p>",
      updated_at: "2026-01-01T14:00:00Z",
    });

    beforeEach(async () => {
      await mountComments([comment({ id: 1, body: "<p>First comment</p>" })]);
      await wrapper.get(EDIT).trigger("click");
    });

    /** De editor in de opmerking die bewerkt wordt. */
    function editEditor() {
      return wrapper
        .get(".comment-card")
        .findComponent(CommentEditorStub) as VueWrapper;
    }

    it("toont een editor in de opmerking", () => {
      expect(editEditor().exists()).toBe(true);
    });

    it("stuurt de gewijzigde tekst naar de server", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(commentsApi.update).toHaveBeenCalledWith(1, "<p>Updated text</p>");
    });

    it("toont de gewijzigde tekst", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(cardText(0)).toContain("Updated text");
    });

    it("meldt dat de opmerking gewijzigd is", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(showSuccess).toHaveBeenCalledWith("Opmerking gewijzigd");
    });

    it("meldt als wijzigen mislukt", async () => {
      commentsApi.update.mockRejectedValueOnce(new Error("Update failed"));

      await submitEditor(editEditor(), "<p>Failed edit</p>");

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet wijzigen");
    });

    it("sluit de editor met annuleren", async () => {
      await wrapper.get(".comment-card .cancel-btn").trigger("click");

      expect(wrapper.find(".comment-card .comment-editor-stub").exists()).toBe(
        false,
      );
    });
  });

  describe("verwijderen", () => {
    beforeEach(() => mountComments([comment({ id: 1 })]));

    async function clickDelete() {
      await wrapper.get(DELETE).trigger("click");
      await flushPromises();
    }

    it("vraagt eerst om bevestiging", async () => {
      confirmDelete.mockReturnValueOnce(false);

      await clickDelete();

      expect(commentsApi.remove).not.toHaveBeenCalled();
    });

    it("verwijdert de opmerking na bevestiging", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(commentsApi.remove).toHaveBeenCalledWith(1);
    });

    it("toont een zacht verwijderde opmerking als verwijderd", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(cardText(0)).toContain("[opmerking verwijderd]");
    });

    it("meldt dat de opmerking verwijderd is", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(showSuccess).toHaveBeenCalledWith("Opmerking verwijderd");
    });

    it("meldt als verwijderen mislukt", async () => {
      commentsApi.remove.mockRejectedValueOnce(new Error("Delete failed"));

      await clickDelete();

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet verwijderen");
    });
  });

  describe("live bijwerken", () => {
    const live = comment({
      id: 4,
      author_id: 3,
      author_name: "Charlie",
      body: "<p>Live comment</p>",
    });

    beforeEach(async () => {
      // Er staat al een opmerking; de live opmerking komt eronder.
      await mountComments([comment({ id: 1 })]);
      await sendRealtime("comment-created", live);
    });

    it("toont een opmerking die elders geplaatst is", () => {
      expect(cardText(1)).toContain("Live comment");
    });

    it("toont een opmerking die elders gewijzigd is", async () => {
      await sendRealtime("comment-modified", {
        ...live,
        body: "<p>Modified live</p>",
      });

      expect(cardText(1)).toContain("Modified live");
    });

    it("toont een opmerking die elders zacht verwijderd is als verwijderd", async () => {
      await sendRealtime("comment-deleted", {
        id: live.id,
        issue_id: ISSUE_ID,
        soft: true,
      });

      expect(exists(".comment-deleted")).toBe(true);
    });

    it("haalt een opmerking weg die elders definitief verwijderd is", async () => {
      await sendRealtime("comment-deleted", {
        id: live.id,
        issue_id: ISSUE_ID,
        soft: false,
      });

      expect(wrapper.text()).not.toContain("Live comment");
    });
  });
});
