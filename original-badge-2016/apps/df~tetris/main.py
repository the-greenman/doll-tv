import buttons
import gc
import pyb
import ugfx

print("I know you're going to dig this...")

class Pos:
    def __init__(self, x, y):
        self.x = x
        self.y = y

    def __add__(self, other):
        return Pos(self.x + other.x, self.y + other.y)

    def __mul__(self, scale):
        return Pos(self.x * scale, self.y * scale)

    def move_down(self):
        return Pos(self.x, self.y - 1)

    def move_left(self):
        return Pos(self.x - 1, self.y)

    def move_right(self):
        return Pos(self.x + 1, self.y)

screen_size = Pos(ugfx.width(), ugfx.height())
print("screen size: %d, %d" % (screen_size.x, screen_size.y))

class Board:
    cols = 10
    rows = 20

    background = ugfx.BLACK

    def __init__(self, offset = None, block_width = 12):
        self.block_width = block_width
        self.size = Pos(self.cols * block_width, self.rows * block_width)
        self.offset = offset or Pos(0, screen_size.y - self.size.y)
        self.furniture = [[self.background] * self.cols for y in range(self.rows)]

    def draw_block(self, pos, colour):
        screen_pos = (pos * self.block_width) + self.offset
        ugfx.area(screen_pos.x, ugfx.height() - screen_pos.y - self.block_width, self.block_width, self.block_width, colour)

    def draw(self, ymin):
        t = pyb.micros()
        # for y in range(ymin, min(ymin + 5, self.rows)):
        #     for x in range(self.cols):
        #         self.draw_block(Pos(x, y), self.furniture[y][x])
        ugfx.area(self.offset.x, self.offset.y, self.size.x, self.size.y, self.background)
        for y in range(min(ymin + 5, self.rows)):
            for x in range(self.cols):
                if self.furniture[y][x] != self.background:
                    self.draw_block(Pos(x, y), self.furniture[y][x])
        print("elapsed: %d" % (pyb.micros() - t))

    def is_pos_avail(self, pos):
        return pos.x >= 0 and pos.y >= 0 and \
               pos.x < self.cols and pos.y < self.rows and \
               self.furniture[pos.y][pos.x] == self.background

    def set_pos(self, pos, colour):
        self.furniture[pos.y][pos.x] = colour

    def clear_lines(self):
        cleared = 0
        y = 0

        while y < self.rows:
            full = True

            for x in range(self.cols):
                if self.furniture[y][x] == self.background:
                    full = False
                    break

            if full:
                # hey, the c++ version looked like this:
                # https://github.com/emfcamp/Mk2-Firmware/blob/master/EMF2014/TetrisApp.cpp#L161
                del self.furniture[y]
                self.furniture.append([self.background] * self.cols)
                cleared += 1
            else:
                y += 1

        return cleared

class Tetrad:
    types = ['i', 'o', 'z', 's', 't', 'l', 'j']

    colours = {
        'i': ugfx.BLUE,
        'o': ugfx.PURPLE,
        'z': ugfx.RED,
        's': ugfx.GREEN,
        't': ugfx.WHITE,
        'l': ugfx.GREY,
        'j': ugfx.ORANGE
    }

    layouts = {
        'i': [[Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(3, 1)],
              [Pos(2, 0), Pos(2, 1), Pos(2, 2), Pos(2, 3)],
              [Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(3, 1)],
              [Pos(2, 0), Pos(2, 1), Pos(2, 2), Pos(2, 3)]],
        'o': [[Pos(0, 0), Pos(0, 1), Pos(1, 0), Pos(1, 1)],
              [Pos(0, 0), Pos(0, 1), Pos(1, 0), Pos(1, 1)],
              [Pos(0, 0), Pos(0, 1), Pos(1, 0), Pos(1, 1)],
              [Pos(0, 0), Pos(0, 1), Pos(1, 0), Pos(1, 1)]],
        'z': [[Pos(0, 1), Pos(1, 0), Pos(1, 1), Pos(2, 0)],
              [Pos(1, 0), Pos(1, 1), Pos(2, 1), Pos(2, 2)],
              [Pos(0, 1), Pos(1, 0), Pos(1, 1), Pos(2, 0)],
              [Pos(1, 0), Pos(1, 1), Pos(2, 1), Pos(2, 2)]],
        's': [[Pos(0, 0), Pos(1, 0), Pos(1, 1), Pos(2, 1)],
              [Pos(2, 0), Pos(1, 1), Pos(2, 1), Pos(1, 2)],
              [Pos(0, 0), Pos(1, 0), Pos(1, 1), Pos(2, 1)],
              [Pos(2, 0), Pos(1, 1), Pos(2, 1), Pos(1, 2)]],
        't': [[Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(1, 2)],
              [Pos(1, 0), Pos(1, 1), Pos(1, 2), Pos(2, 1)],
              [Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(1, 0)],
              [Pos(1, 0), Pos(1, 1), Pos(1, 2), Pos(0, 1)]],
        'l': [[Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(2, 2)],
              [Pos(1, 0), Pos(1, 1), Pos(1, 2), Pos(2, 0)],
              [Pos(0, 0), Pos(0, 1), Pos(1, 1), Pos(2, 1)],
              [Pos(0, 2), Pos(1, 2), Pos(1, 1), Pos(1, 0)]],
        'j': [[Pos(0, 2), Pos(0, 1), Pos(1, 1), Pos(2, 1)],
              [Pos(1, 0), Pos(1, 1), Pos(1, 2), Pos(2, 2)],
              [Pos(0, 1), Pos(1, 1), Pos(2, 1), Pos(2, 0)],
              [Pos(0, 0), Pos(1, 0), Pos(1, 1), Pos(1, 2)]]
    }

    start_positions = {
        'i': Pos(3, 1),
        'o': Pos(4, 1),
        'z': Pos(3, 1),
        's': Pos(3, 1),
        't': Pos(3, 2),
        'l': Pos(3, 2),
        'j': Pos(3, 2)
    }

    def create_random(board):
        return Tetrad(board, Tetrad.types[pyb.rng() % 7])

    def __init__(self, board, type):
        self.board = board

        self.colour = self.colours[type]
        self.layout = self.layouts[type]

        start_pos = self.start_positions[type]
        self.pos = Pos(start_pos.x, board.rows - 1 - start_pos.y)

        self.orient = 0

    def draw(self, board = None):
        board = board or self.board
        for block in range(4):
            board.draw_block(self.pos + self.layout[self.orient][block], self.colour)

    def can_move(self, new_pos = None, new_orient = None):
        new_pos = new_pos or self.pos
        new_orient = new_orient or self.orient
        for block in range(4):
            if not self.board.is_pos_avail(new_pos + self.layout[new_orient][block]):
                return False
        return True

    def can_move_down(self):
        return self.can_move(new_pos = self.pos.move_down())

    def move(self, new_pos = None, new_orient = None):
        new_pos = new_pos or self.pos
        new_orient = new_orient or self.orient
        if (self.can_move(new_pos = new_pos, new_orient = new_orient)):
            self.pos = new_pos
            self.orient = new_orient
            return True
        else:
            return False

    def move_left(self):
        return self.move(new_pos = self.pos.move_left())

    def move_right(self):
        return self.move(new_pos = self.pos.move_right())

    def move_down(self):
        return self.move(new_pos = self.pos.move_down())

    def rotate_left(self):
        return self.move(new_orient = (self.orient - 1) % 4)

    def rotate_right(self):
        return self.move(new_orient = (self.orient + 1) % 4)

    def crystalise(self):
        for block in range(4):
            self.board.set_pos(self.pos + self.layout[self.orient][block], self.colour)

class Tetris:
    score_multipliers = [ 40, 100, 300, 1200 ]

    # Don't blame me, davel came up with this
    tick = 1000.0/59.73
    a = tick * (5.0/40.0)
    b = tick * -5.0
    c = tick * 53.0
    max_level = 20
    fast = 3

    def __init__(self):
        self.board = Board()
        self.set_level(0)
        self.score = 0
        self.tetris = False
        self.current = Tetrad.create_random(self.board)
        self.next = Tetrad.create_random(self.board)
        self.tear = pyb.Pin("TEAR", pyb.Pin.IN)

    def set_level(self, level):
        self.level = level
        self.lines = 0
        if (level >= self.max_level):
            self.period = fast
        else:
            self.period = int((level ^ 2) * self.a + level * self.b + self.c)

    def draw_all(self):
        # while(self.tear.value() == 0): pass
        # while(self.tear.value()): pass

        ugfx.area(self.board.size.x, 0, screen_size.x - self.board.size.x, screen_size.y, ugfx.WHITE)
        ugfx.text(self.board.size.x + 10, 10, "EMFTRIS", ugfx.BLACK)
        ugfx.text(self.board.size.x + 10, 30, "LEVEL: %d" % (self.level + 1), ugfx.BLACK)
        ugfx.text(self.board.size.x + 10, 50, "SCORE: %d" % self.score, ugfx.BLACK)
        if (self.tetris):
            ugfx.text(self.board.size.x + 10, 70, "TETRIS!!!", ugfx.BLACK)
        self.board.draw(self.current.pos.y)
        self.current.draw()

    def play(self):
        while True:
            start = pyb.millis()

            self.tetris = False

            if not self.current.move_down():
                self.current.crystalise()
                self.current = self.next
                self.next = Tetrad.create_random(self.board)
                if not self.current.can_move_down():
                    ugfx.text(self.board.size.x + 10, 70, "GAME OVER!", ugfx.BLACK)
                    break

            cleared = self.board.clear_lines()
            if cleared:
                self.score += self.score_multipliers[cleared - 1] * (self.level + 1)
                self.lines += cleared
                if self.lines >= 10:
                    self.set_level(self.level + 1)
                if cleared == 4:
                    self.tetris = True

            self.draw_all()

            while pyb.elapsed_millis(start) < self.period:
                if buttons.is_triggered("BTN_A", interval = 5):
                    self.current.rotate_right()
                    self.draw_all()
                if buttons.is_triggered("BTN_B", interval = 5):
                    self.current.rotate_left()
                    self.draw_all()
                if buttons.is_triggered("JOY_LEFT", interval = 5):
                    self.current.move_left()
                    self.draw_all()
                if buttons.is_triggered("JOY_RIGHT", interval = 5):
                    self.current.move_right()
                    self.draw_all()
                if buttons.is_triggered("JOY_UP", interval = 5):
                    while self.current.move_down(): pass
                    self.draw_all()
                pyb.wfi()
        gc.collect()

ugfx.init()
ugfx.enable_tear()
ugfx.set_tear_line(screen_size.x >> 1)

buttons.init()
buttons.enable_menu_reset()

while True:
    tetris = Tetris()
    tetris.play()
    while True:
        if buttons.is_triggered("BTN_A"): break
        pyb.wfi()
