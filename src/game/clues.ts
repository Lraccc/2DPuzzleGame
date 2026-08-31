/**
 * Clues for every curated word in the map.
 *
 * General knowledge, pitched at a high-school reader -- no specialist
 * vocabulary required. Note the *answers* are fixed by the map art: the letter
 * tiles physically spell these words, so a clue can be rewritten freely but the
 * word it points to cannot change without redrawing the crossword.
 *
 * Keys are stable word ids (`TEXT@DIRcol,row`) rather than array indices, so
 * re-running `npm run extract` cannot silently shuffle clues onto other words.
 */
export interface Clue {
  clue: string;
  /** Extra accepted answers, beyond the word itself. Compared normalized. */
  accept?: string[];
}

export const CLUES: Record<string, Clue> = {
  // ---- Region 1: The Crystal Vault -------------------------------------
  "STRING@H3,3": { clue: "A thin cord of twisted fibre, used for tying up parcels." },
  "STORY@H4,9": { clue: "A tale that is told or written, whether true or made up." },
  "AGENDA@H7,12": { clue: "The list of items to be discussed at a meeting." },
  "GATEWAY@V8,3": { clue: "An opening in a wall or fence fitted with a gate; a way in." },
  "WIRELESS@H8,7": { clue: "Working without cables. Wi-Fi and Bluetooth are both this." },
  "GREENHOUSE@V8,12": {
    clue: "A glass building used for growing plants out of season, warmed by sunlight.",
  },
  "EXPLORE@H8,21": { clue: "To travel through a place you don't know, to find out what's there." },
  "NATURAL@V10,12": { clue: "Existing in nature; not artificial or man-made." },
  "LANGUAGE@V12,7": { clue: "English, Filipino and Spanish are each an example of this." },
  "CAPTURE@V14,15": {
    clue: "To catch or take hold of something, such as an animal or a great photo.",
  },
  "CANCEL@H14,15": { clue: "To call off an event that had been planned." },
  "CONSUMING@V15,4": {
    clue: "Using up something, such as fuel, time or food.",
  },
  "IMAGE@H15,10": {
    clue: "A picture, photo, or mental impression of something.",
  },
  "PATCH@H19,12": { clue: "A small piece of cloth sewn over a hole to mend it." },
  "SEAL@H19,17": {
    clue: "An Arctic sea mammal; also, to close something so tightly that nothing gets in or out.",
  },
  "CLASSLESS@V22,12": { clue: "Showing no style, taste or good manners." },
  "APPRECIATE@V24,13": { clue: "To be grateful for something, or to recognize its true value." },
  "GENEROUS@V24,2": { clue: "Willing to give more time, money or help than is expected." },

  // ---- Region 2: The Ember Wastes --------------------------------------
  "RECURRENCE@V3,34": { clue: "When something happens again after it had stopped." },
  "RANDOM@H3,34": { clue: "Chosen with no pattern or plan, like a number in a lottery draw." },
  "CANDY@H3,42": {
    clue: "A sweet treat, often eaten as a snack or dessert. Called \"sweets\" in British English.",
    accept: ["SWEETS"],
  },
  "FUNCTION@V5,27": { clue: "The purpose a thing is designed to serve." },
  "FLOAT@H5,27": { clue: "To rest on the surface of water without sinking." },
  "ALARMING@V8,30": { clue: "Causing sudden worry or fear." },
  "ASSIGN@H8,30": { clue: "To hand someone a task, or to give something a value." },
  "INHERITANCE@V11,30": { clue: "Money or property received from a relative who has died." },
  "MAIN@V13,27": { clue: "The largest or most important one — as in the ___ road." },
  "MASTER@H13,27": {
    clue: "Someone with great skill at something; also, to become very good at a skill.",
  },
  "SOLUTION@V14,33": {
    clue: "The answer to a problem; in chemistry, a liquid with something dissolved in it.",
  },
  "ADVENTURE@V16,33": {
    clue: "An exciting journey or experience, often with some risk involved.",
  },
  "RESCUER@V18,27": { clue: "Someone who saves a person or animal from danger." },
  "CYCLE@H18,30": { clue: "A series of events that repeats in the same order, like the water ___." },
  "SIDE@H19,38": { clue: "One face or edge of something, or a position taken in a disagreement." },
  "DESERT@V21,38": { clue: "A dry, sandy region that gets very little rain." },
  "PEACE@V3,45": { clue: "A state of calm with no fighting or conflict." },
  "ARTIST@H3,47": { clue: "Someone who creates paintings, drawings, music or other creative work." },
  "ORANGE@H20,27": { clue: "A round citrus fruit; also, the colour you get by mixing red and yellow." },
  "CHOCOLATE@V25,32": { clue: "A sweet treat made from cacao beans, often melted into bars or drinks." },
  "OUCH@H22,33": { clue: "What you might shout when something suddenly hurts." },
  "RAINBOW@V25,42": { clue: "The arc of colours that appears in the sky after rain." },
  "PENGUIN@V12,42": { clue: "A flightless black-and-white bird that swims well and lives in cold places." },
  "GEM@H12,45": { clue: "A precious stone, cut and polished for jewellery." },
  "ICE@H12,47": { clue: "Water that has frozen solid." },
  "TIGER@H16,47": { clue: "A large, orange-and-black striped big cat." },
  "SUNSET@H1,25": { clue: "The moment the sun disappears below the horizon in the evening." },
  "WINTER@H15,25": { clue: "The coldest season of the year, between autumn and spring." },
  "FOREST@V1,27": { clue: "A large area thickly covered with trees." },

  // ---- Region 3: The Overgrowth ----------------------------------------
  "UNDERSTANDABLE@H29,14": {
    clue: "Able to be grasped or made sense of; a reasonable reaction to a tricky situation.",
  },
  "UNDERSTANDING@V31,12": {
    clue: "Grasping the meaning of something; also, being kind and patient about someone else's feelings.",
  },
  "STATIC@H31,17": {
    clue: "Not moving or changing; also the crackling noise from a badly tuned radio.",
  },
  "IMAGINATIVE@H31,22": {
    clue: "Full of creative ideas; good at picturing things that aren't real.",
  },
  "COMMUNICATE@H32,31": { clue: "To share information, ideas or feelings with another person." },
  "STATE@V34,14": {
    clue: "The condition something is in; also a region of a country, such as Texas.",
  },
  "CLASS@H39,25": { clue: "A group of students taught together." },
  "OBJECT@V39,27": { clue: "A material thing that can be seen and touched." },
  "OVERLOAD@H39,27": { clue: "To put too great a burden or demand on something." },
  "CELEBRATE@V41,19": { clue: "To do something special to mark a happy event, like a birthday." },
  "ATTRACTION@V45,27": {
    clue: "Something that draws a crowd, like a popular ride at an amusement park.",
  },
  "FRIENDSHIP@V31,1": { clue: "A close, caring bond between people who enjoy each other's company." },
  "ISLAND@H31,3": { clue: "A piece of land completely surrounded by water." },
  "DOLPHIN@H31,6": { clue: "A smart, playful sea mammal known for its clicks and whistles." },
  "IGLOO@H31,9": { clue: "A dome-shaped shelter built out of blocks of packed snow." },
  "COURAGEOUS@V39,34": { clue: "Brave; able to face danger or fear without backing down." },
  "STAR@H36,37": { clue: "A glowing point of light seen in the night sky; also, a famous performer." },
  "LAKE@H36,40": { clue: "A large body of water completely surrounded by land." },
  "GRASS@H35,43": { clue: "The green, leafy plant that covers lawns and fields." },
};

/**
 * Answers are compared with punctuation, spacing and case removed, so
 * "candy", "Candy" and "CANDY!" all match CANDY.
 */
export const normalizeAnswer = (value: string) =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, "");
