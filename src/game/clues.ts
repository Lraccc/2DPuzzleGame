/**
 * Clues for every curated word in the map.
 *
 * General knowledge, pitched at a high-school reader -- no specialist
 * vocabulary required. Note the *answers* are fixed by the map art: the letter
 * tiles physically spell these words, so a clue can be rewritten freely but the
 * word it points to cannot change without redrawing the crossword. A handful
 * (GAMEENGINE, ACCESSMODIFIER, SUBSTRING, CONST) are compounds or
 * abbreviations, and are clued as word puzzles rather than definitions.
 *
 * Keys are stable word ids (`TEXT@DIRcol,row`) rather than array indices, so
 * re-running `npm run extract` cannot silently shuffle clues onto other words.
 *
 * Two words are misspelled in the original map art (IDHERITANCE, ABTRACTION).
 * The tiles say what they say, so the clue describes the real term and `accept`
 * takes the correct spelling as well.
 */
export interface Clue {
  clue: string;
  /** Extra accepted answers, beyond the word itself. Compared normalized. */
  accept?: string[];
}

export const CLUES: Record<string, Clue> = {
  // ---- Region 1: The Crystal Vault -------------------------------------
  "STRING@V3,3": { clue: "A thin cord of twisted fibre, used for tying up parcels." },
  "PROXY@V9,4": { clue: "A person given authority to vote or act on someone else's behalf." },
  "AGENDA@V12,7": { clue: "The list of items to be discussed at a meeting." },
  "GATEWAY@H3,8": { clue: "An opening in a wall or fence fitted with a gate; a way in." },
  "WIRELESS@V7,8": { clue: "Working without cables. Wi-Fi and Bluetooth are both this." },
  "GAMEENGINE@H12,8": {
    clue: "Two words: the software that video games are built with. The second word is also the part that powers a car.",
    accept: ["GAME ENGINE"],
  },
  "EXECUTE@V21,8": { clue: "To carry out a plan or an order." },
  "NULLIFY@H12,10": { clue: "To make something legally void, so that it no longer counts." },
  "LANGUAGE@H7,12": { clue: "English, Filipino and Spanish are each an example of this." },
  "COMPILE@H15,14": {
    clue: "To gather facts from many sources and put them together into one list or report.",
  },
  "CANCEL@V15,14": { clue: "To call off an event that had been planned." },
  "SUBSTRING@H4,15": {
    clue: "A shorter run of letters taken from inside a longer one. Begins with a prefix meaning 'under' or 'part of'.",
  },
  "INFER@V10,15": {
    clue: "To work out a conclusion from evidence, rather than being told it directly.",
  },
  "PATCH@V12,19": { clue: "A small piece of cloth sewn over a hole to mend it." },
  "SEAL@V17,19": {
    clue: "An Arctic sea mammal; also, to close something so tightly that nothing gets in or out.",
  },
  "CLASSLESS@H12,22": { clue: "Showing no style, taste or good manners." },

  // ---- Region 2: The Ember Wastes --------------------------------------
  "RECURRENCE@H34,3": { clue: "When something happens again after it had stopped." },
  "RANDOM@V34,3": { clue: "Chosen with no pattern or plan, like a number in a lottery draw." },
  "CONST@V42,3": {
    clue: "The five-letter abbreviation written in front of a value that must never change.",
  },
  "FUNCTION@H27,5": { clue: "The purpose a thing is designed to serve." },
  "FLOAT@V27,5": { clue: "To rest on the surface of water without sinking." },
  "ALARMING@H30,8": { clue: "Causing sudden worry or fear." },
  "ASSIGN@V30,8": { clue: "To hand someone a task, or to give something a value." },
  "INHERITANCE@H30,11": { clue: "Money or property received from a relative who has died." },
  "MAIN@H27,13": { clue: "The largest or most important one — as in the ___ road." },
  "MODULE@V27,13": {
    clue: "A self-contained unit of a course of study, or a detachable part of a spacecraft.",
  },
  "SOLUTION@H33,14": {
    clue: "The answer to a problem; in chemistry, a liquid with something dissolved in it.",
  },
  "INTERFACE@H33,16": {
    clue: "The point where two systems meet — like the screen and buttons you use on a phone.",
  },
  "EXECUTE@H27,18": { clue: "To put a decision into action." },
  "CYCLE@V30,18": { clue: "A series of events that repeats in the same order, like the water ___." },

  // ---- Region 3: The Overgrowth ----------------------------------------
  "ACCESSMODIFIER@V14,29": {
    clue: "Two words. The first means 'a way to get in'; the second means 'something that changes or limits another thing'.",
    accept: ["ACCESS MODIFIER"],
  },
  "ENCAPSULATION@H12,31": {
    clue: "Enclosing something completely, the way a capsule surrounds medicine.",
  },
  "STATIC@V17,31": {
    clue: "Not moving or changing; also the crackling noise from a badly tuned radio.",
  },
  "IDHERITANCE@V22,31": {
    // The map art spells this with a D. The tiles cannot be changed, so both spellings pass.
    clue: "What is passed down from parents to children, such as eye colour. (The tiles here are misspelled — either spelling is accepted.)",
    accept: ["INHERITANCE"],
  },
  "CONSTRUCTOR@V31,32": { clue: "A person or company whose work is putting up buildings." },
  "STATE@H14,34": {
    clue: "The condition something is in; also a region of a country, such as Texas.",
  },
  "CLASS@V25,39": { clue: "A group of students taught together." },
  "OBJECT@H27,39": { clue: "A material thing that can be seen and touched." },
  "OVERLOAD@V27,39": { clue: "To put too great a burden or demand on something." },
  "INTERFACE@H19,41": { clue: "The boundary across which two things meet and communicate." },
  "ABTRACTION@H27,45": {
    // Also misspelled in the map art -- the S is missing.
    clue: "Thinking in general ideas rather than in concrete examples. (The tiles here are misspelled — either spelling is accepted.)",
    accept: ["ABSTRACTION"],
  },
};

/**
 * Answers are compared with punctuation, spacing and case removed, so
 * "game engine", "GameEngine" and "GAME ENGINE" all match GAMEENGINE.
 */
export const normalizeAnswer = (value: string) =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, "");
