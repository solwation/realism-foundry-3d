// Long work is written as a generator, so that a host can spread it over several
// frames. A loop yields wherever `spent()` says that this frame's time is used up.

/** Never out of time: the work runs to its end in one go. */
export const never = () => false

/** Run the steps to the end and return their result. */
export function drain(steps) {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
  }
}
