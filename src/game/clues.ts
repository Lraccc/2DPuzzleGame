/**
 * Clues for every curated word in the map.
 *
 * Authored content -- this is the one part of the game with no counterpart in
 * the Java original, which had no questions at all. Edit freely; the wording is
 * not load-bearing. What IS load-bearing is that every curated word has an
 * entry, which `assertCluesComplete()` checks at startup.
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
  "STRING@V3,3": { clue: "A sequence of characters treated as a single value." },
  "PROXY@V9,4": { clue: "A stand-in object that controls access to another one." },
  "AGENDA@V12,7": { clue: "The ordered list of items to be worked through in a meeting." },
  "GATEWAY@H3,8": { clue: "The network node that traffic passes through to reach another network." },
  "WIRELESS@V7,8": { clue: "Networking without cables." },
  "GAMEENGINE@H12,8": {
    clue: "The reusable software framework a video game is built on top of. Two words.",
    accept: ["GAME ENGINE"],
  },
  "EXECUTE@V21,8": { clue: "To actually run a program or a statement." },
  "NULLIFY@H12,10": { clue: "To make something legally void, or to reduce it to nothing." },
  "LANGUAGE@H7,12": { clue: "Java, Python and TypeScript are each one of these." },
  "COMPILE@H15,14": { clue: "To translate source code into a form the machine can run." },
  "CANCEL@V15,14": { clue: "To stop an operation before it finishes." },
  "SUBSTRING@H4,15": { clue: "A contiguous run of characters taken from inside a larger string." },
  "INFER@V10,15": { clue: "What a compiler does when it works out a type you did not write down." },
  "PATCH@V12,19": { clue: "A small update issued to fix a defect." },
  "SEAL@V17,19": { clue: "To close something so it cannot be opened or extended." },
  "CLASSLESS@H12,22": { clue: "Having no class -- said of an IP addressing scheme, or of bad manners." },

  // ---- Region 2: The Ember Wastes --------------------------------------
  "RECURRENCE@H34,3": { clue: "Something happening again; also the relation that defines a term from earlier ones." },
  "RANDOM@V34,3": { clue: "Unpredictable, chosen without pattern." },
  "CONST@V42,3": { clue: "The keyword declaring a binding that cannot be reassigned." },
  "FUNCTION@H27,5": { clue: "A named, reusable block of code that can take arguments and return a value." },
  "FLOAT@V27,5": { clue: "The primitive type holding a number with a fractional part." },
  "ALARMING@H30,8": { clue: "Causing sudden worry or fear." },
  "ASSIGN@V30,8": { clue: "To give a variable a value." },
  "INHERITANCE@H30,11": { clue: "The mechanism by which a class takes on the members of a parent class." },
  "MAIN@H27,13": { clue: "The method a Java program starts from." },
  "MODULE@V27,13": { clue: "A self-contained unit of code that can be imported elsewhere." },
  "SOLUTION@H33,14": { clue: "The answer to a problem." },
  "INTERFACE@H33,16": { clue: "A contract of method signatures a class promises to implement." },
  "EXECUTE@H27,18": { clue: "To carry out an instruction." },
  "CYCLE@V30,18": { clue: "A sequence that returns to where it began; a loop in a graph." },

  // ---- Region 3: The Overgrowth ----------------------------------------
  "ACCESSMODIFIER@V14,29": {
    clue: "Keywords like public, private and protected are each one of these. Two words.",
    accept: ["ACCESS MODIFIER"],
  },
  "ENCAPSULATION@H12,31": { clue: "Bundling data together with the methods that operate on it, and hiding the internals." },
  "STATIC@V17,31": { clue: "Belonging to the class itself rather than to any one instance." },
  "IDHERITANCE@V22,31": {
    // The map art spells this with a D. The tiles cannot be changed, so both spellings pass.
    clue: "Deriving a subclass from a superclass. (Note: the tiles here are misspelled -- either spelling is accepted.)",
    accept: ["INHERITANCE"],
  },
  "CONSTRUCTOR@V31,32": { clue: "The special method invoked when an object is created." },
  "STATE@H14,34": { clue: "The current values held by an object; what changes when you mutate it." },
  "CLASS@V25,39": { clue: "The blueprint an object is created from." },
  "OBJECT@H27,39": { clue: "An individual instance created from a class." },
  "OVERLOAD@V27,39": { clue: "To define several methods with the same name but different parameters." },
  "INTERFACE@H19,41": { clue: "The boundary across which two components communicate." },
  "ABTRACTION@H27,45": {
    // Also misspelled in the map art -- the S is missing.
    clue: "Hiding complexity behind a simpler surface. (Note: the tiles here are misspelled -- either spelling is accepted.)",
    accept: ["ABSTRACTION"],
  },
};

/**
 * Answers are compared with punctuation, spacing and case removed, so
 * "game engine", "GameEngine" and "GAME ENGINE" all match GAMEENGINE.
 */
export const normalizeAnswer = (value: string) =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, "");
