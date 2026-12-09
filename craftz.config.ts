/** @prose
 * # Departures
 *
 * Where this repository departs from craftz's rules, as `craftz rules holds` says.
 */
export default {
  codeHealth: {
    complexity: { target: 20, over: 5 },
    functionLoc: { target: 50, over: 20 },
    depth: { target: 4, over: 1 },
    params: { target: 4, over: 4 },
    fileLoc: { target: 300, over: 2 },
  },
};
