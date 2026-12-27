/** One visible element, as an engine reads it. Only what carries words or can be used is kept, with the boxes around it. */
export interface TwinNode {
  /** Its place in the page's own markup, for one reading of the page only. */
  path: string;
  tag: string;
  /** What the code calls it (id, class, name, type, role, test id), without anything a language changes. */
  mark: string;
  /** The words it holds itself. Secrets are dotted out. */
  text: string;
  /** Everything it shows, with its children. */
  whole: string;
  /** How a person would name it, for something to press or fill. */
  name?: string;
  /** Words that do not fit are cut off by the box. */
  cut?: true;
  /** The page says that these words are in another language, or that nobody is to translate them. */
  keep?: true;
  /** The side the words, and the box in its surroundings, are clearly pushed to. */
  words?: 'left' | 'right';
  box?: 'left' | 'right';
  kids: TwinNode[];
}

export interface TwinPage {
  url: string;
  title: string;
  lang: string;
  dir: 'ltr' | 'rtl';
  body: TwinNode;
}
