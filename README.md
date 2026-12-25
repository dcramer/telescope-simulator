# Telescope Simulator

A first-person browser game about setting up a telescope in your backyard and looking through it.

Turn out the house lights, carry the parts from the shed, bolt them together, balance the mount, line it up with the pole,
focus, and look at the real sky for that night.

```sh
npm install
npm run dev     # play it at the address it prints
npm test        # unit tests
npm run build   # production build in dist/
```

It needs a desktop browser with WebGL 2, a keyboard and a mouse.

- [Game design](docs/GAME_DESIGN.md)
- [Feedback and to-dos](docs/FEEDBACK.md)
- [Credits and data licences](CREDITS.md)
- [Notes for coding agents](AGENTS.md)

`dev.html` is a test bench for single views of the sky, yard and gear. It is not part of the production build.

## License

The code is under the [Apache License 2.0](LICENSE). Some data and sounds keep their own licences, listed in [NOTICE](NOTICE)
and [CREDITS.md](CREDITS.md).
