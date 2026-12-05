export const parseEvent = (event: string) => {
  try {
    return JSON.parse(event);
  } catch {
    return null;
  }
};

export const parseEvents = (events: string[]) => events.map(parseEvent).filter((event) => event !== null);
