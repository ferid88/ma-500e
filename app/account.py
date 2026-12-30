"""Enregistre les identifiants Fiat dans le trousseau du Mac."""
from getpass import getpass

import keyring

for field, label in (("email", "E-mail Fiat"), ("password", "Mot de passe"), ("pin", "Code PIN")):
    keyring.set_password("fiat500e-chauffage", field, getpass(f"{label} : "))
print("Enregistré dans le trousseau.")
