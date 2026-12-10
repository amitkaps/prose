/** @prose
 * # Departures
 *
 * Where this repository departs from craftz's rules, as `craftz rules holds` says.
 */
export default {
  codeHealth: {
    complexity: { target: 20, over: { 20: 5, 40: 3, 80: 1 } },
    functionLoc: { target: 50, over: { 50: 20, 100: 3 } },
    depth: { target: 4, over: { 4: 1 } },
    params: { target: 4, over: { 4: 4 } },
    fileLoc: { target: 300, over: { 300: 2 } },
  },
};
