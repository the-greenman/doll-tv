### Author: Karolis
### Description: Silly little game
### Category: Game
### License: MIT
### Appname : Accelerometer game

import ugfx
import buttons
import pyb
from imu import IMU
from math import atan2
from math import sin
from math import cos
import math

ugfx.init()
buttons.init()
ugfx.clear(ugfx.YELLOW)
accel = IMU()

size = 5

x = 200
y = 200

oX = 0
oY = 0
oInertia = 0

ugfx.clear(ugfx.PURPLE)

while not buttons.is_pressed("BTN_MENU"):
    if buttons.is_pressed("BTN_A"):
        ugfx.clear(ugfx.PURPLE)

    # other run away!
    ugfx.fill_circle(int(oX), int(oY), 5, ugfx.PURPLE)
    if ((x-oX)*(x-oX) + (y-oY)*(y-oY)) < size + 4:
        if x < 160:
            oX = 360
            oY = 120
        else:
            oX = 0
            oY = 120
        size = size + 1
    if oX == 0 or oY == 0 or oX >= 320 or oY == 240:
        oInertia = oInertia + math.pi
    speed = 30/((x-oX)*(x-oX) + (y-oY)*(y-oY))
    direction = (atan2( x-oX , y-oY ) + oInertia*9)/10
    oX = max(0, min(320, int(oX + sin(direction)*speed) ))
    oY = max(0, min(240, int(oY + cos(direction)*speed) ))
    ugfx.fill_circle(int(oX), int(oY), 5, ugfx.GREEN)

    acc = accel.get_acceleration()
    dp = [acc['x'] * 10, acc['y'] * 10]
    # ugfx.text(20, 40, str(x), ugfx.BLACK)
    # ugfx.text(20, 60, str(y), ugfx.BLACK)
    ugfx.fill_circle(x, y, size, ugfx.GRAY)
    x = max(0, min(320, int(x + dp[0]) ))
    y = max(0, min(240, int(y + dp[1]) ))
    ugfx.fill_circle(x, y, size, ugfx.RED)

    pyb.delay(15)
    pyb.wfi()
