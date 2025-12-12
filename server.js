// server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

io.on('connection', socket => {
  console.log('socket connected', socket.id);

  socket.on('join', roomId => {
    socket.join(roomId);
    socket.to(roomId).emit('peer-joined', socket.id);
    socket.roomId = roomId;
    console.log(`${socket.id} joined ${roomId}`);
  });

  socket.on('offer', ({ roomId, sdp }) => {
    socket.to(roomId).emit('offer', { from: socket.id, sdp });
  });

  socket.on('answer', ({ roomId, sdp }) => {
    socket.to(roomId).emit('answer', { from: socket.id, sdp });
  });

  socket.on('candidate', ({ roomId, candidate }) => {
    socket.to(roomId).emit('candidate', { from: socket.id, candidate });
  });

  socket.on('chat', ({ roomId, message, name }) => {
    // broadcast chat to room
    io.to(roomId).emit('chat', { from: socket.id, name, message, time: Date.now() });
  });

  socket.on('disconnect', () => {
    const r = socket.roomId;
    if (r) socket.to(r).emit('peer-left', socket.id);
    console.log('socket disconnected', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on ${PORT}`));
