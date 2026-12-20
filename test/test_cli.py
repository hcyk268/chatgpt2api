import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import cli


class CLITests(unittest.TestCase):
    def test_first_run_creates_unique_key_without_copying_repository_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            first = Path(temporary) / "first"
            second = Path(temporary) / "second"
            with patch.dict(os.environ, {}, clear=True):
                self.assertTrue(cli.initialize_home(first))
                self.assertTrue(cli.initialize_home(second))
            first_config = json.loads((first / "config.json").read_text())
            second_config = json.loads((second / "config.json").read_text())
            self.assertEqual(set(first_config), {"auth-key"})
            self.assertGreaterEqual(len(first_config["auth-key"]), 32)
            self.assertNotEqual(first_config["auth-key"], second_config["auth-key"])

    def test_existing_config_is_preserved(self):
        with tempfile.TemporaryDirectory() as temporary:
            home = Path(temporary)
            original = '{"auth-key":"existing-key","custom":true}\n'
            (home / "config.json").write_text(original)
            self.assertFalse(cli.initialize_home(home))
            self.assertEqual((home / "config.json").read_text(), original)

    def test_explicit_auth_key_is_used_for_fresh_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch.dict(os.environ, {"CHATGPT2API_AUTH_KEY": "explicit-key"}):
                cli.initialize_home(Path(temporary))
            self.assertEqual(json.loads((Path(temporary) / "config.json").read_text())["auth-key"], "explicit-key")

    def test_help_and_version_do_not_initialize_data(self):
        for option in ("--help", "--version"):
            with self.subTest(option=option), patch.object(cli, "initialize_home") as initialize:
                with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as result:
                    cli.main([option])
                self.assertEqual(result.exception.code, 0)
                initialize.assert_not_called()

    def test_invalid_port_does_not_initialize_data(self):
        with patch.object(cli, "initialize_home") as initialize:
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as result:
                cli.main(["--port", "70000"])
            self.assertEqual(result.exception.code, 2)
            initialize.assert_not_called()

    def test_home_environment_override(self):
        with patch.dict(os.environ, {"CHATGPT2API_HOME": "~/custom-chatgpt2api"}):
            self.assertEqual(cli.default_home(), Path.home() / "custom-chatgpt2api")

    def test_backend_uses_selected_home_for_config_and_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            home = Path(temporary).resolve()
            (home / "config.json").write_text('{"auth-key":"isolated-test-key"}')
            environment = {**os.environ, "CHATGPT2API_HOME": str(home)}
            result = subprocess.run(
                [sys.executable, "-c", "import json; from services.config import CONFIG_FILE, DATA_DIR, VERSION_FILE; print(json.dumps([str(CONFIG_FILE),str(DATA_DIR),str(VERSION_FILE)]))"],
                cwd=Path(__file__).resolve().parents[1], env=environment, capture_output=True, text=True, check=True,
            )
            config, data, version = map(Path, json.loads(result.stdout))
            self.assertEqual(config, home / "config.json")
            self.assertEqual(data, home / "data")
            self.assertEqual(version, Path(cli.__file__).with_name("VERSION"))


if __name__ == "__main__":
    unittest.main()
