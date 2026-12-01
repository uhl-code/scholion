// Worker of the browser fixtures: requests the URL it is sent, then says it is done, whatever the
// answer was.
addEventListener('message', (event: MessageEvent<string>) => {
  void fetch(event.data)
    .then(
      (response) => response.body?.cancel(),
      () => undefined,
    )
    .then(() => {
      postMessage('done');
    });
});
