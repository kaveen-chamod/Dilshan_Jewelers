export const SESSION_UNAVAILABLE_MESSAGE =
  'Unable to verify your session. Check your connection and try again.'

export async function getSessionState(requestCurrentUser) {
  try {
    return {
      user: await requestCurrentUser(),
      authError: '',
    }
  } catch (error) {
    const status = error?.response?.status
    if (status && status < 500) {
      return { user: null, authError: '' }
    }

    return {
      user: null,
      authError: SESSION_UNAVAILABLE_MESSAGE,
    }
  }
}
