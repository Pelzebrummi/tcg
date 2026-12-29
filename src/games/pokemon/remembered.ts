/** Computes every answer once. */
export const remembered = <T>(compute: (key: string) => T): ((key: string) => T) => {
  const answers = new Map<string, T>();
  return (key) => {
    if (answers.has(key)) return answers.get(key) as T;
    const answer = compute(key);
    answers.set(key, answer);
    return answer;
  };
};
