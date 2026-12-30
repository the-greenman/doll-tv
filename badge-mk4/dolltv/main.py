"""A tiny TV for the doll house"""

___name___         = "Doll TV"
___license___      = "MIT"
___categories___   = ["Fun"]

# TiLDA Mk4 entry point. The Mk4 launcher needs this docstring-and-___key___ header,
# and the Mk3 one needs "###" lines first, so on the Mk4 the shared
# badge/apps/dolltv/main.py is sent as dolltv/dtv_main.py (see tools/badgectl.py).
# Importing it starts the TV.
import sys
sys.path.append("/flash/dolltv")
import dtv_main
