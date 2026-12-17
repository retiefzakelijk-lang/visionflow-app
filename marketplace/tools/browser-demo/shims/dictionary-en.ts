// dictionary-en reads its files with fs at import time; bundle them as text instead.
import aff from 'dict-en-aff';
import dic from 'dict-en-dic';

const enc = new TextEncoder();
export default { aff: enc.encode(aff as unknown as string), dic: enc.encode(dic as unknown as string) };
