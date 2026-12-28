# Installation and local use

The simulator is a static website. A modern browser can open the installed copy without an internet connection. Keep the HTML, CSS and JavaScript files together in the extracted folder.

## Download and open

1. Download the [repository ZIP](https://github.com/satr/cnc/archive/refs/heads/main.zip).
2. Extract the archive on your computer.
3. Open `index.html` in your browser.
4. Select **Simulate** and press **Play** to try the included example.

## Install with Git

If Git is installed, run:

```sh
git clone https://github.com/satr/cnc.git
cd cnc
```

Open `index.html` from that folder. To update a Git checkout, run `git pull` in the same folder and refresh the browser.

## Run on localhost

If the browser limits clipboard or saving features when opening a local file, serve the same folder on localhost. With Python 3 installed, run this from the extracted or cloned repository:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) and keep the terminal running. Press **Ctrl+C** to stop the server. File picker and clipboard support still depend on the browser and its permissions.

[Documentation index](../README.md)
